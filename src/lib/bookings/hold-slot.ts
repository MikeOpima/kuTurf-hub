import type { Pool } from "pg";

export const HOLD_MINUTES = 5;

const EXCLUSION_VIOLATION = "23P01";

export class SlotTakenError extends Error {
  constructor() {
    super("This slot has already been taken");
    this.name = "SlotTakenError";
  }
}

export type HoldRequest = {
  pitchId: string;
  userId: string;
  startsAt: Date;
  endsAt: Date;
  /** Work both amounts out on the server, never from what the browser sends. */
  totalUgx: number;
  depositUgx: number;
};

export type Hold = { id: string; holdExpiresAt: Date };

/** Reserves a slot while the player pays. Throws SlotTakenError if it is gone. */
export async function holdSlot(pool: Pool, request: HoldRequest): Promise<Hold> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // One hold at a time per pitch, so simultaneous requests queue up rather
    // than deadlock. The bookings_no_overlap constraint is the real guarantee.
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('pitch:' || $1::text, 0))",
      [request.pitchId],
    );
    // clock_timestamp(), because NOW() is fixed before the wait for the lock.
    await client.query(
      `UPDATE bookings SET status = 'EXPIRED'
       WHERE pitch_id = $1 AND status = 'HELD' AND hold_expires_at <= clock_timestamp()`,
      [request.pitchId],
    );
    const { rows } = await client.query<{ id: string; hold_expires_at: Date }>(
      `INSERT INTO bookings
         (pitch_id, booked_by, created_by, status, starts_at, ends_at,
          hold_expires_at, total_ugx, deposit_ugx)
       VALUES ($1, $2, $2, 'HELD', $3, $4,
               clock_timestamp() + make_interval(mins => $5), $6, $7)
       RETURNING id, hold_expires_at`,
      [
        request.pitchId,
        request.userId,
        request.startsAt,
        request.endsAt,
        HOLD_MINUTES,
        request.totalUgx,
        request.depositUgx,
      ],
    );
    await client.query("COMMIT");
    return { id: rows[0].id, holdExpiresAt: rows[0].hold_expires_at };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if ((error as { code?: string }).code === EXCLUSION_VIOLATION) {
      throw new SlotTakenError();
    }
    throw error;
  } finally {
    client.release();
  }
}
