import type { Pool, PoolClient } from "pg";
import { clock, planSlots } from "./admin/timetable";
import { hashPassword, verifyPassword } from "./auth/password";
import { inTransaction } from "./db";
import { DEMO_TEAM, demoResults } from "./demo-results";
import { writeResult } from "./stats/results";

/**
 * Setting DEMO_PASSWORD turns a site into a demo: pretend payments, sample turfs and shared accounts.
 * One that is too short counts as missing.
 */
export function demoPassword(): string | null {
  const password = process.env.DEMO_PASSWORD?.trim() ?? "";
  return password.length >= 8 ? password : null;
}

/** Netlify only hosts the demo, so a missing password there is a setup step someone skipped. */
export const isDemoUnfinished = () => Boolean(process.env.NETLIFY_DB_URL) && !demoPassword();

export const DEMO_ACCOUNTS = [
  { name: "Demo Player", phone: "256700000003", does: "Books a slot, adds the team and shares the QR code" },
  { name: "Demo Turf Admin", phone: "256700000002", does: "Runs Demo Turf Kampala: bookings, time slots and payments" },
  { name: "Demo Hub Admin", phone: "256700000001", does: "Runs KuTurf Hub: every turf, payouts and refunds" },
] as const;
const [PLAYER, TURF_ADMIN, HUB_ADMIN] = DEMO_ACCOUNTS;

const DAYTIME = { opens: "08:00", closes: "17:00", tier: "STANDARD", priceUgx: 80_000 };
const EVENING = { opens: "17:00", closes: "22:00", tier: "PEAK_FLOODLIGHT", priceUgx: 120_000 };
const TURFS = [
  { name: "Demo Turf Kampala", slug: "demo-turf-kampala", location: "Kampala", pitches: ["Pitch A", "Pitch B"] },
  { name: "Demo Turf Entebbe", slug: "demo-turf-entebbe", location: "Entebbe", pitches: ["Main pitch"] },
];

/**
 * On a demo site, adds the sample turfs, accounts and results if they aren't there. The accounts are
 * shared, so it also puts their password back if DEMO_PASSWORD or one of them was changed.
 */
export async function prepareDemo(pool: Pool): Promise<void> {
  const password = demoPassword();
  if (!password) return;
  await inTransaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('demo', 0))");
    await addAccountsAndTurfs(client, password);
    // Checked on its own, because a demo can be older than results are.
    const results = await client.query("SELECT 1 FROM teams t JOIN turfs f ON f.id = t.turf_id WHERE f.slug = $1 AND t.name = $2", [TURFS[0].slug, DEMO_TEAM]);
    if (!results.rowCount) await addResults(client);
  });
}

async function addAccountsAndTurfs(client: PoolClient, password: string): Promise<void> {
  const accounts = await client.query<{ hash: string; isHubAdmin: boolean }>(
    `SELECT password_hash AS hash, is_platform_admin AS "isHubAdmin" FROM users WHERE phone_msisdn = ANY($1)`,
    [DEMO_ACCOUNTS.map((account) => account.phone)],
  );
  const isSetUp = accounts.rows.some((account) => account.isHubAdmin);
  // They normally share one hash, which keeps this to a single check.
  const hashes = new Set(accounts.rows.map((account) => account.hash));
  if (isSetUp && hashes.size === 1 && (await verifyPassword(password, accounts.rows[0].hash))) return;
  const hash = await hashPassword(password);
  for (const account of DEMO_ACCOUNTS) {
    await client.query(
      `INSERT INTO users (full_name, phone_msisdn, password_hash, is_platform_admin) VALUES ($1, $2, $3, $4)
       ON CONFLICT (phone_msisdn) DO UPDATE SET full_name = EXCLUDED.full_name, must_change_password = FALSE,
         password_hash = EXCLUDED.password_hash, is_platform_admin = EXCLUDED.is_platform_admin`,
      [account.name, account.phone, hash, account === HUB_ADMIN],
    );
  }
  if (isSetUp) return;
  for (const turf of TURFS) {
    const { rows } = await client.query<{ id: string }>(
      "INSERT INTO turfs (name, slug, location_name) VALUES ($1, $2, $3) RETURNING id",
      [turf.name, turf.slug, turf.location],
    );
    for (const name of turf.pitches) {
      const pitch = await client.query<{ id: string }>(
        `INSERT INTO pitches (turf_id, name, pitch_size, default_price_ugx, deposit_percent, has_floodlights)
         VALUES ($1, $2, '5_A_SIDE', $3, 50, TRUE) RETURNING id`,
        [rows[0].id, name, DAYTIME.priceUgx],
      );
      for (const hours of [DAYTIME, EVENING]) {
        const slots = planSlots([0, 1, 2, 3, 4, 5, 6], hours.opens, hours.closes, 60);
        await client.query(
          `INSERT INTO time_slots (pitch_id, day_of_week, start_time, duration_minutes, price_ugx, rate_tier)
           SELECT $1, day, start, 60, $4, $5 FROM UNNEST($2::int[], $3::time[]) AS slot (day, start)`,
          [pitch.rows[0].id, slots.map((s) => s.day), slots.map((s) => clock(s.startMinute)), hours.priceUgx, hours.tier],
        );
      }
    }
  }
  await client.query(
    `INSERT INTO turf_members (turf_id, user_id, role)
     SELECT t.id, u.id, 'ADMIN' FROM turfs t, users u WHERE t.slug = $1 AND u.phone_msisdn = $2`,
    [TURFS[0].slug, TURF_ADMIN.phone],
  );
}

/** Past matches at the first turf, all paid in cash, with the latest left for someone to enter its result. */
async function addResults(client: PoolClient): Promise<void> {
  const { rows } = await client.query<{ turfId: string; pitchId: string; player: string; admin: string }>(
    `SELECT t.id AS "turfId", p.id AS "pitchId", u.id AS player, a.id AS admin
     FROM turfs t JOIN pitches p ON p.turf_id = t.id, users u, users a
     WHERE t.slug = $1 AND u.phone_msisdn = $2 AND a.phone_msisdn = $3 ORDER BY p.id LIMIT 1`,
    [TURFS[0].slug, PLAYER.phone, TURF_ADMIN.phone],
  );
  const { turfId, pitchId, player, admin } = rows[0];
  for (const { daysAgo, teams, result } of demoResults) {
    // Skips a time someone has already booked.
    const booking = await client.query<{ id: string }>(
      `INSERT INTO bookings (pitch_id, booked_by, created_by, status, starts_at, ends_at, total_ugx, deposit_ugx, checked_in_at)
       SELECT $1, $2, $2, 'CONFIRMED', s, s + INTERVAL '1 hour', $4, 0, s
       FROM (SELECT ((NOW() AT TIME ZONE 'Africa/Kampala')::date - $3::int + TIME '19:00') AT TIME ZONE 'Africa/Kampala' AS s) x
       ON CONFLICT DO NOTHING RETURNING id`,
      [pitchId, player, daysAgo, EVENING.priceUgx],
    );
    const id = booking.rows[0]?.id;
    if (!id) continue;
    await client.query("INSERT INTO payments (booking_id, method, purpose, amount_ugx, status, recorded_by) VALUES ($1, 'CASH', 'FULL', $2, 'SUCCESSFUL', $3)", [id, EVENING.priceUgx, admin]);
    for (const team of teams) await client.query("INSERT INTO booking_teams (booking_id, name) VALUES ($1, $2)", [id, team]);
    if (result) await writeResult(client, turfId, admin, id, result);
  }
}
