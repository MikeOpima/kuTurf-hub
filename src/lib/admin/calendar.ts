import type { Pool } from "pg";
import type { TurfRole } from "../auth/accounts";
import { reserve } from "../bookings/reserve";
import { inTransaction } from "../db";
import { UserError } from "../errors";
import { oweCancellationRefunds, PAID_UGX } from "../payments/core";
import type { RateTier } from "./timetable";

export type CalendarBooking = {
  id: string;
  pitchId: string;
  type: "ONLINE" | "WALK_IN" | "MAINTENANCE";
  status: "HELD" | "CONFIRMED" | "CANCELLED";
  startsAt: Date;
  endsAt: Date;
  name: string | null;
  phone: string | null;
  totalUgx: number;
  paidUgx: number;
  checkedInAt: Date | null;
  shareToken: string;
  score: string | null;
};
export type FreeSlot = {
  id: string;
  pitchId: string;
  startsAt: Date;
  endsAt: Date;
  priceUgx: number;
  tier: RateTier;
  isOver: boolean;
};

const ACTIVE = "(b.status = 'CONFIRMED' OR (b.status = 'HELD' AND b.hold_expires_at > NOW()))";
const SLOT_TIMES = `
  CROSS JOIN LATERAL (SELECT ($2::date + ts.start_time) AT TIME ZONE 'Africa/Kampala' AS starts_at) s
  CROSS JOIN LATERAL (SELECT s.starts_at + make_interval(mins => ts.duration_minutes) AS ends_at) e`;

export async function getDay(pool: Pool, turfId: string, date: string) {
  const [bookings, free] = await Promise.all([
    pool.query<CalendarBooking>(
      `SELECT b.id, b.pitch_id AS "pitchId", b.booking_type AS type, b.status, b.starts_at AS "startsAt",
              b.ends_at AS "endsAt", COALESCE(b.customer_name, u.full_name) AS name,
              COALESCE(b.customer_phone, u.phone_msisdn) AS phone, b.total_ugx AS "totalUgx", ${PAID_UGX} AS "paidUgx",
              b.checked_in_at AS "checkedInAt", b.share_token AS "shareToken",
              (SELECT string_agg(goals::text, ' – ' ORDER BY side DESC) FROM match_sides WHERE booking_id = b.id) AS score
       FROM bookings b JOIN pitches p ON p.id = b.pitch_id LEFT JOIN users u ON u.id = b.booked_by
       WHERE p.turf_id = $1 AND (${ACTIVE} OR b.status = 'CANCELLED')
         AND b.starts_at < ($2::date + 1)::timestamp AT TIME ZONE 'Africa/Kampala'
         AND b.ends_at > $2::date::timestamp AT TIME ZONE 'Africa/Kampala'
       ORDER BY b.starts_at`,
      [turfId, date],
    ),
    listFreeSlots(pool, turfId, date),
  ]);
  return { bookings: bookings.rows, free };
}

export async function listFreeSlots(pool: Pool, turfId: string, date: string): Promise<FreeSlot[]> {
  const { rows } = await pool.query<FreeSlot>(
      `SELECT ts.id, ts.pitch_id AS "pitchId", s.starts_at AS "startsAt", e.ends_at AS "endsAt",
              ts.price_ugx AS "priceUgx", ts.rate_tier AS tier, e.ends_at <= NOW() AS "isOver"
       FROM time_slots ts JOIN pitches p ON p.id = ts.pitch_id ${SLOT_TIMES}
       WHERE p.turf_id = $1 AND p.is_active AND ts.is_available AND ts.day_of_week = EXTRACT(DOW FROM $2::date)
         AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.pitch_id = ts.pitch_id AND ${ACTIVE}
                         AND b.starts_at < e.ends_at AND b.ends_at > s.starts_at)
       ORDER BY s.starts_at`,
      [turfId, date],
  );
  return rows;
}

/** The exact times and price of a weekly slot on a date, or an error if it can't be booked. */
export async function getOpenSlot(pool: Pool, turfId: string, slotId: string, date: string) {
  const { rows } = await pool.query<{
    pitchId: string; pitchName: string; startsAt: Date; endsAt: Date; priceUgx: number; depositPercent: number; hasStarted: boolean; isOver: boolean;
  }>(
    `SELECT ts.pitch_id AS "pitchId", p.name AS "pitchName", s.starts_at AS "startsAt", e.ends_at AS "endsAt",
            ts.price_ugx AS "priceUgx", p.deposit_percent AS "depositPercent", s.starts_at <= NOW() AS "hasStarted", e.ends_at <= NOW() AS "isOver"
     FROM time_slots ts JOIN pitches p ON p.id = ts.pitch_id ${SLOT_TIMES}
     WHERE p.turf_id = $1 AND p.is_active AND ts.is_available AND ts.id = $3
       AND ts.day_of_week = EXTRACT(DOW FROM $2::date)`,
    [turfId, date, slotId],
  );
  if (!rows[0]) throw new UserError("That time slot is no longer open.");
  return rows[0];
}

export async function addWalkIn(
  pool: Pool,
  turfId: string,
  staffId: string,
  walkIn: { slotId: string; date: string; name: string; phone: string | null },
): Promise<void> {
  const slot = await getOpenSlot(pool, turfId, walkIn.slotId, walkIn.date);
  if (slot.isOver) throw new UserError("That time slot has already finished.");
  await reserve(pool, {
    type: "WALK_IN",
    pitchId: slot.pitchId,
    createdBy: staffId,
    startsAt: slot.startsAt,
    endsAt: slot.endsAt,
    totalUgx: slot.priceUgx,
    depositUgx: 0,
    customerName: walkIn.name,
    customerPhone: walkIn.phone,
  });
}

export async function blockPitch(
  pool: Pool,
  turfId: string,
  staffId: string,
  block: { pitchId: string; startsAt: Date; endsAt: Date; note: string },
): Promise<void> {
  if (block.endsAt <= block.startsAt) throw new UserError("The block has to end after it starts.");
  if (block.endsAt.getTime() - block.startsAt.getTime() > 31 * 24 * 60 * 60 * 1000) {
    throw new UserError("Block at most 31 days at a time.");
  }
  if (block.endsAt <= new Date()) throw new UserError("That time has already passed.");
  const pitch = await pool.query("SELECT 1 FROM pitches WHERE turf_id = $1 AND id = $2", [turfId, block.pitchId]);
  if (!pitch.rowCount) throw new UserError("That pitch no longer exists.");
  await reserve(pool, { type: "MAINTENANCE", createdBy: staffId, totalUgx: 0, depositUgx: 0, ...block });
}

/** Everything paid is owed back. Only admins can cancel a player's online booking. */
export async function cancelBooking(pool: Pool, turfId: string, userId: string, role: TurfRole, bookingId: string): Promise<void> {
  await inTransaction(pool, async (client) => {
  const { rowCount } = await client.query(
    `UPDATE bookings b SET status = 'CANCELLED', cancelled_at = NOW(), cancelled_by = $3
     FROM pitches p WHERE p.id = b.pitch_id AND p.turf_id = $1 AND b.id = $2
       AND b.status = 'CONFIRMED' AND b.ends_at > NOW() AND ($4 = 'ADMIN' OR b.booking_type <> 'ONLINE')`,
    [turfId, bookingId, userId, role],
  );
  if (!rowCount) throw new UserError("This booking can't be cancelled any more, or needs an admin to cancel it.");
  await oweCancellationRefunds(client, bookingId, false);
  });
}

export async function setCheckedIn(pool: Pool, turfId: string, bookingId: string, checkedIn: boolean): Promise<void> {
  const { rowCount } = await pool.query(
    `UPDATE bookings b SET checked_in_at = CASE WHEN $3 THEN NOW() END
     FROM pitches p WHERE p.id = b.pitch_id AND p.turf_id = $1 AND b.id = $2
       AND b.status = 'CONFIRMED' AND b.booking_type <> 'MAINTENANCE'`,
    [turfId, bookingId, checkedIn],
  );
  if (!rowCount) throw new UserError("That booking is no longer active.");
}
