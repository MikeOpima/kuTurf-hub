import type { Pool, PoolClient } from "pg";
import { inTransaction } from "../db";
import { UserError } from "../errors";

export const HOLD_MINUTES = 5;

const EXCLUSION_VIOLATION = "23P01";

/** Without a deposit up front, this stops one person taking every slot. */
export const MAX_UPCOMING_BOOKINGS = 3;

export class SlotTakenError extends UserError {
  constructor() {
    super("There is already a booking at this time.");
    this.name = "SlotTakenError";
  }
}

/**
 * One change to a pitch's calendar at a time, so simultaneous requests queue up
 * rather than deadlock. The bookings_no_overlap constraint is the real guarantee.
 */
export async function lockPitch(client: PoolClient, pitchId: string): Promise<void> {
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended('pitch:' || $1::text, 0))", [pitchId]);
}

type Reservation = {
  pitchId: string;
  createdBy: string;
  startsAt: Date;
  endsAt: Date;
  /** Work both amounts out on the server, never from what the browser sends. */
  totalUgx: number;
  depositUgx: number;
} & (
  | { type: "ONLINE"; bookedBy: string; hold: boolean }
  | { type: "WALK_IN"; customerName: string; customerPhone: string | null }
  | { type: "MAINTENANCE"; note: string }
);

/**
 * The one way to put anything on a pitch's calendar. An online booking can start
 * as a short hold while the player pays; the rest are confirmed straight away.
 * Throws SlotTakenError if any part of the time is gone.
 */
export async function reserve(pool: Pool, r: Reservation): Promise<{ id: string; holdExpiresAt: Date | null }> {
  const online = r.type === "ONLINE";
  const hold = online && r.hold;
  try {
    return await inTransaction(pool, async (client) => {
      if (online) {
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended('player:' || $1::text, 0))", [r.bookedBy]);
        const { rows } = await client.query<{ count: number }>(
          `SELECT COUNT(*)::int AS count FROM bookings
           WHERE booked_by = $1 AND booking_type = 'ONLINE' AND ends_at > NOW()
             AND (status = 'CONFIRMED' OR (status = 'HELD' AND hold_expires_at > clock_timestamp()))`,
          [r.bookedBy],
        );
        if (rows[0].count >= MAX_UPCOMING_BOOKINGS) {
          throw new UserError(`You can have ${MAX_UPCOMING_BOOKINGS} upcoming bookings at a time.`);
        }
      }
      await lockPitch(client, r.pitchId);
      // clock_timestamp(), because NOW() is fixed before the wait for the lock.
      await client.query(
        `UPDATE bookings SET status = 'EXPIRED'
         WHERE pitch_id = $1 AND status = 'HELD' AND hold_expires_at <= clock_timestamp()`,
        [r.pitchId],
      );
      const { rows } = await client.query<{ id: string; hold_expires_at: Date | null }>(
        `INSERT INTO bookings
           (pitch_id, booking_type, booked_by, created_by, customer_name, customer_phone,
            status, starts_at, ends_at, total_ugx, deposit_ugx, hold_expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
                 clock_timestamp() + make_interval(mins => $12))
         RETURNING id, hold_expires_at`,
        [
          r.pitchId,
          r.type,
          online ? r.bookedBy : null,
          r.createdBy,
          r.type === "WALK_IN" ? r.customerName : r.type === "MAINTENANCE" ? r.note : null,
          r.type === "WALK_IN" ? r.customerPhone : null,
          hold ? "HELD" : "CONFIRMED",
          r.startsAt,
          r.endsAt,
          r.totalUgx,
          r.depositUgx,
          hold ? HOLD_MINUTES : null, // no minutes means no expiry
        ],
      );
      return { id: rows[0].id, holdExpiresAt: rows[0].hold_expires_at };
    });
  } catch (error) {
    if ((error as { code?: string }).code === EXCLUSION_VIOLATION) throw new SlotTakenError();
    throw error;
  }
}
