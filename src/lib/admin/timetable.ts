import type { Pool } from "pg";
import { inTransaction } from "../db";
import { UserError } from "../errors";

export const RATE_TIERS = ["OFF_PEAK", "STANDARD", "PEAK_FLOODLIGHT", "WEEKEND"] as const;
export type RateTier = (typeof RATE_TIERS)[number];

export type WeeklySlot = { day: number; startMinute: number; duration: number };
export type TimetableSlot = WeeklySlot & { id: string; priceUgx: number; tier: RateTier; isAvailable: boolean };

const DAY = 24 * 60;
const WEEK = 7 * DAY;

/** "18:30" for 1110. */
export const clock = (minute: number) =>
  `${String(Math.floor((minute % DAY) / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Fills opening hours with slots. A closing time at or before opening means the next day. */
export function planSlots(days: number[], opens: string, closes: string, duration: number): WeeklySlot[] {
  const start = minutes(opens);
  const end = minutes(closes) <= start ? minutes(closes) + DAY : minutes(closes);
  return days.flatMap((day) => {
    const slots: WeeklySlot[] = [];
    for (let at = start; at + duration <= end; at += duration) {
      slots.push({ day: (day + Math.floor(at / DAY)) % 7, startMinute: at % DAY, duration });
    }
    return slots;
  });
}

/** Treats the week as a circle, so late Saturday can clash with early Sunday. */
export function slotsOverlap(a: WeeklySlot, b: WeeklySlot): boolean {
  const gap = (from: WeeklySlot, to: WeeklySlot) =>
    (to.day * DAY + to.startMinute - from.day * DAY - from.startMinute + WEEK) % WEEK;
  return gap(a, b) < a.duration || gap(b, a) < b.duration;
}

const SELECT_SLOTS = `
  SELECT ts.id, ts.day_of_week AS day, ts.duration_minutes AS duration, ts.price_ugx AS "priceUgx",
         (EXTRACT(HOUR FROM ts.start_time) * 60 + EXTRACT(MINUTE FROM ts.start_time))::int AS "startMinute",
         ts.rate_tier AS tier, ts.is_available AS "isAvailable"
  FROM time_slots ts JOIN pitches p ON p.id = ts.pitch_id
  WHERE p.turf_id = $1 AND p.id = $2
  ORDER BY ts.day_of_week, ts.start_time`;

export async function listSlots(pool: Pool, turfId: string, pitchId: string): Promise<TimetableSlot[]> {
  return (await pool.query<TimetableSlot>(SELECT_SLOTS, [turfId, pitchId])).rows;
}

/** Adds the slots that fit and leaves existing ones alone. */
export async function addSlots(
  pool: Pool,
  turfId: string,
  pitchId: string,
  planned: WeeklySlot[],
  priceUgx: number,
  tier: RateTier,
): Promise<{ added: number; skipped: number }> {
  return inTransaction(pool, async (client) => {
    const pitch = await client.query("SELECT 1 FROM pitches WHERE turf_id = $1 AND id = $2 FOR UPDATE", [turfId, pitchId]);
    if (!pitch.rowCount) throw new UserError("That pitch no longer exists.");
    const taken: WeeklySlot[] = (await client.query<TimetableSlot>(SELECT_SLOTS, [turfId, pitchId])).rows;
    let added = 0;
    for (const slot of planned) {
      if (taken.some((other) => slotsOverlap(slot, other))) continue;
      await client.query(
        `INSERT INTO time_slots (pitch_id, day_of_week, start_time, duration_minutes, price_ugx, rate_tier)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [pitchId, slot.day, clock(slot.startMinute), slot.duration, priceUgx, tier],
      );
      taken.push(slot);
      added++;
    }
    return { added, skipped: planned.length - added };
  });
}

export async function updateSlot(
  pool: Pool,
  turfId: string,
  slotId: string,
  change: { priceUgx: number; tier: RateTier; isAvailable: boolean },
): Promise<void> {
  const { rowCount } = await pool.query(
    `UPDATE time_slots ts SET price_ugx = $3, rate_tier = $4, is_available = $5
     FROM pitches p WHERE p.id = ts.pitch_id AND p.turf_id = $1 AND ts.id = $2`,
    [turfId, slotId, change.priceUgx, change.tier, change.isAvailable],
  );
  if (!rowCount) throw new UserError("That time slot no longer exists.");
}

export async function clearDay(pool: Pool, turfId: string, pitchId: string, day: number): Promise<number> {
  const { rowCount } = await pool.query(
    `DELETE FROM time_slots ts USING pitches p
     WHERE p.id = ts.pitch_id AND p.turf_id = $1 AND p.id = $2 AND ts.day_of_week = $3`,
    [turfId, pitchId, day],
  );
  return rowCount ?? 0;
}
