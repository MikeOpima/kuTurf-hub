import type { Pool, PoolClient } from "pg";
import { HOLD_MINUTES, lockPitch } from "../bookings/reserve";
import { inTransaction } from "../db";
import { UserError } from "../errors";
import type { FinalResult, Network, PaymentProvider } from "./provider";

const EXCLUSION_VIOLATION = "23P01";
const MAX_ATTEMPTS = 5;

export type RefundReason = "CANCELLED" | "SLOT_TAKEN" | "OVERPAID" | "WRONG_AMOUNT";

/** Money kept for booking b: everything received, less everything owed or paid back. */
export const PAID_UGX = `(
  (SELECT COALESCE(SUM(amount_ugx), 0) FROM payments WHERE booking_id = b.id AND status = 'SUCCESSFUL')
  - (SELECT COALESCE(SUM(amount_ugx), 0) FROM refunds WHERE booking_id = b.id))::int`;

/**
 * Makes other changes to this booking's money wait their turn. Add up the money
 * in a later query: totals read in the locking query itself can be out of date.
 */
export async function lockBooking(client: PoolClient, bookingId: string): Promise<void> {
  await client.query("SELECT 1 FROM bookings WHERE id = $1 FOR UPDATE", [bookingId]);
}

export const depositFor = (totalUgx: number, percent: number) => Math.ceil((totalUgx * percent) / 100);

/** Asks the player to pay the deposit, everything, or whatever is left. Returns a page to send them to, if any. */
export async function startPayment(
  pool: Pool,
  provider: PaymentProvider,
  userId: string,
  bookingId: string,
  choice: { full: boolean; phone: string; network: Network },
): Promise<string | null> {
  const payment = await inTransaction(pool, async (client) => {
    await lockBooking(client, bookingId);
    const { rows } = await client.query<{
      status: string; holdOver: boolean; totalUgx: number; depositUgx: number; paidUgx: number; isOver: boolean;
    }>(
      `SELECT b.status, b.hold_expires_at <= NOW() AS "holdOver", b.total_ugx AS "totalUgx",
              b.deposit_ugx AS "depositUgx", ${PAID_UGX} AS "paidUgx", b.ends_at <= NOW() AS "isOver"
       FROM bookings b WHERE b.id = $1 AND b.booked_by = $2`,
      [bookingId, userId],
    );
    const booking = rows[0];
    const held = booking?.status === "HELD";
    if (!booking || booking.isOver || (held ? booking.holdOver : booking.status !== "CONFIRMED")) {
      throw new UserError("This booking can't be paid for any more. Please book the slot again.");
    }
    const left = booking.totalUgx - booking.paidUgx;
    if (left <= 0) throw new UserError("This booking is already paid in full.");

    const attempts = await client.query<{ count: number; open: boolean | null }>(
      `SELECT COUNT(*)::int AS count, bool_or(status = 'PENDING' AND created_at > NOW() - INTERVAL '2 minutes') AS open
       FROM payments WHERE booking_id = $1 AND method <> 'CASH'`,
      [bookingId],
    );
    if (attempts.rows[0].open) {
      throw new UserError("Your last payment request is still open. Approve it, or wait 2 minutes and try again.");
    }
    if (attempts.rows[0].count >= MAX_ATTEMPTS) throw new UserError("Too many payment attempts. Please call the turf.");

    const depositOnly = held && !choice.full && booking.depositUgx < left;
    const amountUgx = depositOnly ? booking.depositUgx : left;
    if (held) {
      await client.query("UPDATE bookings SET hold_expires_at = NOW() + make_interval(mins => $2) WHERE id = $1", [bookingId, HOLD_MINUTES]);
    }
    const inserted = await client.query<{ reference: string }>(
      `INSERT INTO payments (booking_id, method, purpose, amount_ugx, payer_msisdn, provider)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING reference_id AS reference`,
      [bookingId, choice.network, depositOnly ? "DEPOSIT" : held ? "FULL" : "BALANCE", amountUgx, choice.phone, provider.name],
    );
    return { reference: inserted.rows[0].reference, amountUgx };
  });

  try {
    return await provider.start({ ...payment, phone: choice.phone, network: choice.network });
  } catch (error) {
    // Stays pending: the request may have reached them before the connection failed.
    console.error("Payment request failed", payment.reference, error);
    throw new UserError("We couldn't reach the payment service. Wait 2 minutes, then try again.");
  }
}

/** Records what the payment company says. Safe to call any number of times, in any order. */
export async function syncPayment(pool: Pool, provider: PaymentProvider, reference: string): Promise<void> {
  const result = await provider.check(reference);
  if (result.status === "PENDING") return;
  await inTransaction(pool, (client) => settle(client, reference, result));
}

async function settle(client: PoolClient, reference: string, result: FinalResult) {
  const found = await client.query<{ id: string; bookingId: string; pitchId: string }>(
    `SELECT p.id, b.id AS "bookingId", b.pitch_id AS "pitchId"
     FROM payments p JOIN bookings b ON b.id = p.booking_id WHERE p.reference_id = $1`,
    [reference],
  );
  if (!found.rows[0]) throw new Error(`No payment ${reference}`);
  const { id, bookingId, pitchId } = found.rows[0];
  // The same order as reserve(): pitch, then booking, then payment.
  await lockPitch(client, pitchId);
  await lockBooking(client, bookingId);
  const { rows } = await client.query<{ status: string; hasStarted: boolean; totalUgx: number; paidUgx: number }>(
    `SELECT b.status, b.starts_at <= NOW() AS "hasStarted", b.total_ugx AS "totalUgx", ${PAID_UGX} AS "paidUgx"
     FROM bookings b WHERE b.id = $1`,
    [bookingId],
  );
  const booking = rows[0];
  const payment = (await client.query<{ status: string; amountUgx: number }>(
    `SELECT status, amount_ugx AS "amountUgx" FROM payments WHERE id = $1 FOR UPDATE`, [id],
  )).rows[0];
  if (payment.status === "SUCCESSFUL") return;
  if (result.status === "FAILED") {
    await client.query("UPDATE payments SET status = 'FAILED', updated_at = NOW() WHERE id = $1", [id]);
    return;
  }

  await client.query(
    `UPDATE payments SET status = 'SUCCESSFUL', amount_ugx = $2, provider_transaction_id = $3,
       raw_webhook_payload = $4, updated_at = NOW() WHERE id = $1`,
    [id, result.amountUgx, result.transactionId, JSON.stringify(result.raw)],
  );
  const owe = (amountUgx: number, reason: RefundReason) => addRefund(client, bookingId, amountUgx, "PLATFORM", reason);

  if (result.amountUgx !== payment.amountUgx) return owe(result.amountUgx, "WRONG_AMOUNT");
  if (booking.status === "CANCELLED") return owe(result.amountUgx, "CANCELLED");
  if (booking.status === "CONFIRMED") {
    const over = booking.paidUgx + result.amountUgx - booking.totalUgx;
    return over > 0 ? owe(Math.min(over, result.amountUgx), "OVERPAID") : undefined;
  }
  // The money came after the hold ran out: keep the booking if the slot is still free.
  if (booking.status === "EXPIRED" && booking.hasStarted) return owe(result.amountUgx, "SLOT_TAKEN");
  await client.query("SAVEPOINT confirm");
  try {
    await client.query("UPDATE bookings SET status = 'CONFIRMED', hold_expires_at = NULL WHERE id = $1", [bookingId]);
  } catch (error) {
    if ((error as { code?: string }).code !== EXCLUSION_VIOLATION) throw error;
    await client.query("ROLLBACK TO SAVEPOINT confirm");
    await owe(result.amountUgx, "SLOT_TAKEN");
  }
}

async function addRefund(client: PoolClient, bookingId: string, amountUgx: number, owedBy: "PLATFORM" | "TURF", reason: RefundReason) {
  await client.query("INSERT INTO refunds (booking_id, amount_ugx, owed_by, reason) VALUES ($1, $2, $3, $4)", [bookingId, amountUgx, owedBy, reason]);
}

/**
 * Call inside the transaction that cancels the booking, after updating its row.
 * A player who cancels gives up the deposit; when the turf cancels, everything goes back.
 */
export async function oweCancellationRefunds(client: PoolClient, bookingId: string, keepDeposit: boolean): Promise<void> {
  const { rows } = await client.query<{ online: number; cash: number; depositUgx: number }>(
    `SELECT b.deposit_ugx AS "depositUgx",
       ((SELECT COALESCE(SUM(amount_ugx), 0) FROM payments WHERE booking_id = b.id AND status = 'SUCCESSFUL' AND method <> 'CASH')
        - (SELECT COALESCE(SUM(amount_ugx), 0) FROM refunds WHERE booking_id = b.id AND owed_by = 'PLATFORM'))::int AS online,
       ((SELECT COALESCE(SUM(amount_ugx), 0) FROM payments WHERE booking_id = b.id AND status = 'SUCCESSFUL' AND method = 'CASH')
        - (SELECT COALESCE(SUM(amount_ugx), 0) FROM refunds WHERE booking_id = b.id AND owed_by = 'TURF'))::int AS cash
     FROM bookings b WHERE b.id = $1`,
    [bookingId],
  );
  const { online, cash, depositUgx } = rows[0];
  const onlineBack = online - (keepDeposit ? Math.min(depositUgx, online) : 0);
  if (onlineBack > 0) await addRefund(client, bookingId, onlineBack, "PLATFORM", "CANCELLED");
  if (cash > 0) await addRefund(client, bookingId, cash, "TURF", "CANCELLED");
}

/** Checks a booking's open payments. */
export async function syncBooking(pool: Pool, provider: PaymentProvider, bookingId: string): Promise<void> {
  const { rows } = await pool.query<{ reference: string }>(
    "SELECT reference_id AS reference FROM payments WHERE booking_id = $1 AND status = 'PENDING' AND provider = $2",
    [bookingId, provider.name],
  );
  for (const { reference } of rows) await syncPayment(pool, provider, reference);
}

/** Catches payments whose payer closed the page. Meant to run every minute or so. */
export async function syncOpenPayments(pool: Pool, provider: PaymentProvider): Promise<{ checked: number; failed: number }> {
  const { rows } = await pool.query<{ reference: string }>(
    `SELECT reference_id AS reference FROM payments
     WHERE status = 'PENDING' AND provider = $1 AND created_at > NOW() - INTERVAL '3 days'
     ORDER BY updated_at LIMIT 100`,
    [provider.name],
  );
  let failed = 0;
  for (const { reference } of rows) {
    try {
      await syncPayment(pool, provider, reference);
      // Moves it to the back of the queue, so old ones can't crowd out new ones.
      await pool.query("UPDATE payments SET updated_at = NOW() WHERE reference_id = $1 AND status = 'PENDING'", [reference]);
    } catch (error) {
      failed++;
      console.error("Couldn't check payment", reference, error);
    }
  }
  return { checked: rows.length, failed };
}
