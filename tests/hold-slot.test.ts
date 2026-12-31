import { runner } from "node-pg-migrate";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { holdSlot, SlotTakenError } from "@/lib/bookings/hold-slot";

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) throw new Error("TEST_DATABASE_URL is not set");
if (!new URL(databaseUrl).pathname.endsWith("_test")) {
  throw new Error("TEST_DATABASE_URL must name a database ending in _test, because tests wipe it");
}

const pool = new Pool({ connectionString: databaseUrl, max: 20 });
let userId: string;
let pitchId: string;
let otherPitchId: string;

beforeAll(async () => {
  await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
  await runner({
    databaseUrl,
    dir: "migrations",
    direction: "up",
    migrationsTable: "pgmigrations",
    log: () => {},
  });
  userId = (
    await pool.query(
      `INSERT INTO users (full_name, phone_msisdn, password_hash)
       VALUES ('Test Captain', '256700000000', 'x') RETURNING id`,
    )
  ).rows[0].id;
  const turfId = (
    await pool.query(
      `INSERT INTO turfs (name, slug, location_name)
       VALUES ('Test Turf', 'test-turf', 'Kampala') RETURNING id`,
    )
  ).rows[0].id;
  const pitches = await pool.query(
    `INSERT INTO pitches (turf_id, name, pitch_size, default_price_ugx)
     VALUES ($1, 'A', '5_A_SIDE', 100000), ($1, 'B', '7_A_SIDE', 150000) RETURNING id`,
    [turfId],
  );
  [pitchId, otherPitchId] = pitches.rows.map((row) => row.id);
});

beforeEach(() => pool.query("DELETE FROM bookings"));
afterAll(() => pool.end());

function hold(startHour: number, hours = 1, pitch = pitchId) {
  const startsAt = new Date(Date.UTC(2030, 0, 5, startHour));
  return holdSlot(pool, {
    pitchId: pitch,
    userId,
    startsAt,
    endsAt: new Date(startsAt.getTime() + hours * 3_600_000),
    totalUgx: 100_000,
    depositUgx: 50_000,
  });
}

test("only one of many simultaneous requests gets the slot", async () => {
  const results = await Promise.allSettled(Array.from({ length: 20 }, () => hold(15)));
  const failures = results.filter((r) => r.status === "rejected");
  expect(failures).toHaveLength(19);
  for (const failure of failures) expect(failure.reason).toBeInstanceOf(SlotTakenError);
});

test("the database itself refuses an overlap, whatever code writes it", async () => {
  await hold(15);
  await expect(
    pool.query(
      `INSERT INTO bookings (pitch_id, created_by, booking_type, status, starts_at, ends_at, total_ugx, deposit_ugx)
       VALUES ($1, $2, 'MAINTENANCE', 'CONFIRMED', '2030-01-05T15:30Z', '2030-01-05T16:30Z', 0, 0)`,
      [pitchId, userId],
    ),
  ).rejects.toMatchObject({ code: "23P01" });
});

test("a longer booking that partly overlaps is refused", async () => {
  await hold(15);
  await expect(hold(14, 2)).rejects.toBeInstanceOf(SlotTakenError);
});

test("back-to-back matches and other pitches are allowed", async () => {
  await hold(15);
  await hold(16);
  await hold(15, 1, otherPitchId);
});

test("an expired hold frees the slot, an unexpired one does not", async () => {
  const first = await hold(15);
  await expect(hold(15)).rejects.toBeInstanceOf(SlotTakenError);
  await pool.query("UPDATE bookings SET hold_expires_at = NOW() - INTERVAL '1 second' WHERE id = $1", [first.id]);
  await hold(15);
  const { rows } = await pool.query("SELECT status FROM bookings WHERE id = $1", [first.id]);
  expect(rows[0].status).toBe("EXPIRED");
});

test("a slot can run past midnight", async () => {
  await pool.query(
    `INSERT INTO time_slots (pitch_id, day_of_week, start_time, duration_minutes, price_ugx)
     VALUES ($1, 6, '23:00', 60, 120000), ($1, 5, '23:30', 60, 120000)`,
    [pitchId],
  );
});
