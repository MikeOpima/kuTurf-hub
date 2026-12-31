import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { deleteResult, getResult, saveResult, type MatchEvent, type Result } from "@/lib/stats/results";
import { getTeamStats, listRegularsInMatch, listTeams } from "@/lib/stats/teams";
import { freshDatabase } from "./helpers/database";

let pool: Pool;
let turf: string;
let otherTurf: string;
let pitch: string;
let staff: string;
let captain: string;
let stranger: string;

const side = (team: string, goals: number, rest = {}) => ({ team, goals, yellows: 0, reds: 0, corners: 0, penalties: 0, subs: 0, ...rest });
const result = (home: [string, number], away: [string, number], events: MatchEvent[] = []): Result => ({ home: side(...home), away: side(...away), events });

/** An online match that began this many hours ago; negative means still to come. */
async function match(hoursAgo: number, bookedBy = captain, teams: string[] = []) {
  const { rows } = await pool.query(
    `INSERT INTO bookings (pitch_id, booked_by, created_by, status, starts_at, ends_at, total_ugx, deposit_ugx)
     VALUES ($1, $2, $2, 'CONFIRMED', NOW() - make_interval(hours => $3), NOW() - make_interval(hours => $3 - 1), 0, 0) RETURNING id`,
    [pitch, bookedBy, hoursAgo],
  );
  for (const name of teams) await pool.query("INSERT INTO booking_teams (booking_id, name) VALUES ($1, $2)", [rows[0].id, name]);
  return rows[0].id as string;
}
const play = async (hoursAgo: number, played: Result) => {
  const id = await match(hoursAgo);
  await saveResult(pool, turf, staff, id, played);
  return id;
};
const tokenOf = async (name: string) => (await listTeams(pool, turf)).find((team) => team.name === name)!.token;

beforeAll(async () => {
  pool = await freshDatabase();
  const add = async (sql: string, values: unknown[]) => (await pool.query(`${sql} RETURNING id`, values)).rows[0].id as string;
  const user = (n: number) => add("INSERT INTO users (full_name, phone_msisdn, password_hash) VALUES ($1, $2, 'x')", [`User ${n}`, `25670000000${n}`]);
  [staff, captain, stranger] = [await user(1), await user(2), await user(3)];
  turf = await add("INSERT INTO turfs (name, slug, location_name) VALUES ('One', 'one', 'Kampala')", []);
  otherTurf = await add("INSERT INTO turfs (name, slug, location_name) VALUES ('Two', 'two', 'Entebbe')", []);
  pitch = await add("INSERT INTO pitches (turf_id, name, pitch_size, default_price_ugx) VALUES ($1, 'Main', '5_A_SIDE', 0)", [turf]);
});
beforeEach(() => pool.query("DELETE FROM bookings; DELETE FROM teams"));
afterAll(() => pool.end());

test("stats appear at the third match and add up across bookings, whatever the capitals or side", async () => {
  await play(30, result(["Nile Rovers", 3], ["Hill Stars", 1], [
    { side: "HOME", kind: "GOAL", minute: 12, player: "Okello" },
    { side: "HOME", kind: "GOAL", minute: null, player: "okello" },
    { side: "AWAY", kind: "GOAL", minute: 40, player: "Musa" },
  ]));
  await play(20, result(["Lake United", 2], ["nile rovers", 2]));
  const token = await tokenOf("Nile Rovers");
  expect(await getTeamStats(pool, token)).toBeNull();

  await play(10, { home: side("Hill Stars", 1), away: side("NILE ROVERS", 0, { yellows: 2, corners: 4 }), events: [] });
  const stats = (await getTeamStats(pool, token))!;
  expect(stats).toMatchObject({ name: "Nile Rovers", played: 3, won: 1, drawn: 1, lost: 1, own: { goals: 5, yellows: 2, corners: 4 }, against: { goals: 4 } });
  expect(stats.scorers).toMatchObject([{ goals: 2 }]);
  expect(stats.matches.map((m) => m.side)).toEqual(["AWAY", "AWAY", "HOME"]);
  expect(stats.matches[2]).toMatchObject({ minutes: 60, home: { team: "Nile Rovers", goals: 3 }, events: [{ minute: 12 }, { minute: 40 }, { minute: null }] });
});

test("correcting a result replaces it, and removing or cancelling takes it out of the stats", async () => {
  const id = await play(5, result(["Nile Rovers", 1], ["Hill Stars", 0]));
  await saveResult(pool, turf, staff, id, result(["Nile Rovers", 1], ["Lake United", 4]));
  expect(await getResult(pool, id)).toMatchObject({ away: { team: "Lake United", goals: 4 } });
  expect((await listTeams(pool, turf)).map((team) => team.name)).toEqual(["Lake United", "Nile Rovers"]);
  await pool.query("UPDATE bookings SET status = 'CANCELLED' WHERE id = $1", [id]);
  expect(await listTeams(pool, turf)).toEqual([]);
  await pool.query("UPDATE bookings SET status = 'CONFIRMED' WHERE id = $1", [id]);
  await deleteResult(pool, otherTurf, id);
  expect(await getResult(pool, id)).not.toBeNull();
  await deleteResult(pool, turf, id);
  expect(await getResult(pool, id)).toBeNull();
});

test("refuses results for another turf, a match still to come, and totals that don't add up", async () => {
  const id = await match(2);
  const good = result(["Nile Rovers", 1], ["Hill Stars", 0]);
  const goal = (minute: number | null, player: string | null = null): MatchEvent => ({ side: "HOME", kind: "GOAL", minute, player });
  await expect(saveResult(pool, otherTurf, staff, id, good)).rejects.toThrow("no match to record");
  await expect(saveResult(pool, turf, staff, await match(-5), good)).rejects.toThrow("once the match has started");
  await expect(saveResult(pool, turf, staff, id, result(["Same", 1], ["same", 0]))).rejects.toThrow("different name");
  await expect(saveResult(pool, turf, staff, id, { ...good, events: [goal(1), goal(2)] })).rejects.toThrow("than its total (1)");
  await expect(saveResult(pool, turf, staff, id, { ...good, events: [goal(61)] })).rejects.toThrow("60 minutes long");
  await expect(saveResult(pool, turf, staff, id, { ...good, events: [goal(null)] })).rejects.toThrow("a minute, a player");
  expect(await listTeams(pool, turf)).toEqual([]);
});

test("two results between the same teams can be saved at once", async () => {
  const ids = await Promise.all([10, 20, 30, 40].map((hours) => match(hours)));
  await Promise.all(ids.map((id, i) => saveResult(pool, turf, staff, id, i % 2 ? result(["A", 1], ["B", 0]) : result(["B", 1], ["A", 0]))));
  expect((await listTeams(pool, turf)).map((team) => team.played)).toEqual([4, 4]);
});

test("borrowing a regular team's name doesn't open its stats", async () => {
  for (const hours of [10, 20, 30]) await play(hours, result(["Nile Rovers", 1], ["Hill Stars", 0]));
  const names = async (bookingId: string) => (await listRegularsInMatch(pool, bookingId)).map((team) => team.name);
  expect(await names(await match(-10, captain, ["nile rovers", "New Team"]))).toEqual(["Nile Rovers"]);
  expect(await names(await match(-20, stranger, ["Nile Rovers"]))).toEqual([]);

  const played = await match(3, stranger, ["Nile Rovers"]);
  await saveResult(pool, turf, staff, played, result(["Nile Rovers", 1], ["New Team", 0]));
  expect(await names(played)).toEqual(["Nile Rovers"]);
});
