import type { Pool } from "pg";
import { inTransaction } from "../db";
import { UserError } from "../errors";
import { lockBooking, PAID_UGX, type RefundReason } from "./core";

export type Owed = { turfId: string; name: string; nowUgx: number; upcomingUgx: number };
export type Refund = {
  id: string; amountUgx: number; reason: RefundReason; name: string | null; phone: string | null; turfName: string; createdAt: Date;
};
export type PaymentRow = {
  id: string; bookingId: string; method: string; amountUgx: number; status: string; createdAt: Date; name: string | null; startsAt: Date; canVoid: boolean;
};

/**
 * What KuTurf Hub holds for each turf. Money for a match that hasn't been played
 * is kept back, because it may still have to be refunded.
 */
const OWED = `
  SELECT t.id AS "turfId", t.name,
         (COALESCE(SUM(n.net) FILTER (WHERE n.done), 0)
           - (SELECT COALESCE(SUM(amount_ugx), 0) FROM payouts WHERE turf_id = t.id))::int AS "nowUgx",
         COALESCE(SUM(n.net) FILTER (WHERE NOT n.done), 0)::int AS "upcomingUgx"
  FROM turfs t
  LEFT JOIN pitches p ON p.turf_id = t.id
  LEFT JOIN LATERAL (
    SELECT (b.ends_at <= NOW() OR b.status IN ('CANCELLED', 'EXPIRED')) AS done,
           (SELECT COALESCE(SUM(amount_ugx), 0) FROM payments WHERE booking_id = b.id AND status = 'SUCCESSFUL' AND method <> 'CASH')
           - (SELECT COALESCE(SUM(amount_ugx), 0) FROM refunds WHERE booking_id = b.id AND owed_by = 'PLATFORM') AS net
    FROM bookings b WHERE b.pitch_id = p.id
  ) n ON TRUE`;

export async function listOwed(pool: Pool): Promise<Owed[]> {
  return (await pool.query<Owed>(`${OWED} GROUP BY t.id ORDER BY t.name`)).rows;
}

export async function getOwed(pool: Pool, turfId: string): Promise<Owed> {
  return (await pool.query<Owed>(`${OWED} WHERE t.id = $1 GROUP BY t.id`, [turfId])).rows[0];
}

/** Records money already sent to a turf. It doesn't send anything itself. */
export async function recordPayout(pool: Pool, adminId: string, turfId: string, amountUgx: number, reference: string): Promise<void> {
  await inTransaction(pool, async (client) => {
    await client.query("SELECT 1 FROM turfs WHERE id = $1 FOR UPDATE", [turfId]);
    const owed = (await client.query<Owed>(`${OWED} WHERE t.id = $1 GROUP BY t.id`, [turfId])).rows[0];
    if (!owed) throw new UserError("That turf no longer exists.");
    if (amountUgx > owed.nowUgx) throw new UserError("That is more than this turf is owed for finished matches.");
    await client.query("INSERT INTO payouts (turf_id, amount_ugx, reference, paid_by) VALUES ($1, $2, $3, $4)", [turfId, amountUgx, reference, adminId]);
  });
}

export async function listPayouts(pool: Pool, turfId: string) {
  return (await pool.query<{ id: string; amountUgx: number; reference: string; paidAt: Date }>(
    `SELECT id, amount_ugx AS "amountUgx", reference, paid_at AS "paidAt" FROM payouts WHERE turf_id = $1 ORDER BY paid_at DESC LIMIT 50`,
    [turfId],
  )).rows;
}

const REFUND_FROM = `FROM refunds r JOIN bookings b ON b.id = r.booking_id JOIN pitches p ON p.id = b.pitch_id
  JOIN turfs t ON t.id = p.turf_id LEFT JOIN users u ON u.id = b.booked_by`;

/** With a turf, the cash refunds it owes; without one, the refunds KuTurf Hub owes. */
export async function listRefundsDue(pool: Pool, turfId: string | null): Promise<Refund[]> {
  return (await pool.query<Refund>(
    `SELECT r.id, r.amount_ugx AS "amountUgx", r.reason, COALESCE(b.customer_name, u.full_name) AS name,
            COALESCE((SELECT payer_msisdn FROM payments WHERE booking_id = b.id AND status = 'SUCCESSFUL' AND payer_msisdn IS NOT NULL
                      ORDER BY id DESC LIMIT 1), b.customer_phone, u.phone_msisdn) AS phone,
            t.name AS "turfName", r.created_at AS "createdAt"
     ${REFUND_FROM}
     WHERE r.status = 'DUE' AND CASE WHEN $1::bigint IS NULL THEN r.owed_by = 'PLATFORM' ELSE r.owed_by = 'TURF' AND t.id = $1 END
     ORDER BY r.created_at`,
    [turfId],
  )).rows;
}

export async function markRefundPaid(pool: Pool, turfId: string | null, userId: string, refundId: string, reference: string | null): Promise<void> {
  const { rowCount } = await pool.query(
    `UPDATE refunds SET status = 'PAID', paid_by = $3, paid_at = NOW(), reference = $4
     WHERE id = (SELECT r.id ${REFUND_FROM} WHERE r.id = $2
                 AND CASE WHEN $1::bigint IS NULL THEN r.owed_by = 'PLATFORM' ELSE r.owed_by = 'TURF' AND t.id = $1 END)
       AND status = 'DUE'`,
    [turfId, refundId, userId, reference],
  );
  if (!rowCount) throw new UserError("That refund has already been marked as paid.");
}

export async function recordCash(pool: Pool, turfId: string, staffId: string, bookingId: string, amountUgx: number): Promise<void> {
  await inTransaction(pool, async (client) => {
    await lockBooking(client, bookingId);
    const { rows } = await client.query<{ left: number; paid: number }>(
      `SELECT b.total_ugx - ${PAID_UGX} AS left, ${PAID_UGX} AS paid FROM bookings b JOIN pitches p ON p.id = b.pitch_id
       WHERE p.turf_id = $1 AND b.id = $2 AND b.status = 'CONFIRMED' AND b.booking_type <> 'MAINTENANCE'`,
      [turfId, bookingId],
    );
    if (!rows[0]) throw new UserError("That booking is no longer active.");
    if (amountUgx > rows[0].left) throw new UserError("That is more than what is left to pay.");
    await client.query(
      `INSERT INTO payments (booking_id, method, purpose, amount_ugx, status, recorded_by) VALUES ($1, 'CASH', $2, $3, 'SUCCESSFUL', $4)`,
      [bookingId, rows[0].paid === 0 && amountUgx === rows[0].left ? "FULL" : "BALANCE", amountUgx, staffId],
    );
  });
}

/** For cash entered by mistake. The record stays, marked void. */
export async function voidCash(pool: Pool, turfId: string, paymentId: string): Promise<void> {
  await inTransaction(pool, async (client) => {
    const booking = await client.query<{ status: string }>(
      `SELECT b.status FROM bookings b JOIN pitches p ON p.id = b.pitch_id JOIN payments pay ON pay.booking_id = b.id
       WHERE p.turf_id = $1 AND pay.id = $2 FOR UPDATE OF b`,
      [turfId, paymentId],
    );
    const { rowCount } = booking.rows[0]?.status === "CONFIRMED"
      ? await client.query("UPDATE payments SET status = 'VOID', updated_at = NOW() WHERE id = $1 AND method = 'CASH' AND status = 'SUCCESSFUL'", [paymentId])
      : { rowCount: 0 };
    if (!rowCount) throw new UserError("That record can't be removed.");
  });
}

/** Totals for matches played between two dates in Kampala, both included. */
export async function getMatchTotals(pool: Pool, turfId: string, from: string, to: string) {
  const { rows } = await pool.query<{ matches: number; expectedUgx: number; mobileUgx: number; cashUgx: number; unpaidUgx: number }>(
    `SELECT COUNT(*)::int AS matches, COALESCE(SUM(total), 0)::int AS "expectedUgx", COALESCE(SUM(paid - cash), 0)::int AS "mobileUgx",
            COALESCE(SUM(cash), 0)::int AS "cashUgx", COALESCE(SUM(total - paid), 0)::int AS "unpaidUgx"
     FROM (SELECT b.total_ugx AS total, ${PAID_UGX} AS paid,
                  ((SELECT COALESCE(SUM(amount_ugx), 0) FROM payments WHERE booking_id = b.id AND status = 'SUCCESSFUL' AND method = 'CASH')
                   - (SELECT COALESCE(SUM(amount_ugx), 0) FROM refunds WHERE booking_id = b.id AND owed_by = 'TURF')) AS cash
           FROM bookings b JOIN pitches p ON p.id = b.pitch_id
           WHERE p.turf_id = $1 AND b.status = 'CONFIRMED' AND b.booking_type <> 'MAINTENANCE'
             AND b.starts_at >= $2::date::timestamp AT TIME ZONE 'Africa/Kampala'
             AND b.starts_at < ($3::date + 1)::timestamp AT TIME ZONE 'Africa/Kampala') m`,
    [turfId, from, to],
  );
  return rows[0];
}

/** Payments received or attempted between two dates in Kampala, newest first. */
export async function listPayments(pool: Pool, turfId: string, from: string, to: string): Promise<PaymentRow[]> {
  return (await pool.query<PaymentRow>(
    `SELECT pay.id, b.id AS "bookingId", pay.method, pay.amount_ugx AS "amountUgx", pay.status, pay.created_at AS "createdAt",
            COALESCE(b.customer_name, u.full_name) AS name, b.starts_at AS "startsAt",
            (pay.method = 'CASH' AND pay.status = 'SUCCESSFUL' AND b.status = 'CONFIRMED') AS "canVoid"
     FROM payments pay JOIN bookings b ON b.id = pay.booking_id JOIN pitches p ON p.id = b.pitch_id LEFT JOIN users u ON u.id = b.booked_by
     WHERE p.turf_id = $1 AND pay.created_at >= $2::date::timestamp AT TIME ZONE 'Africa/Kampala'
       AND pay.created_at < ($3::date + 1)::timestamp AT TIME ZONE 'Africa/Kampala'
     ORDER BY pay.created_at DESC LIMIT 200`,
    [turfId, from, to],
  )).rows;
}
