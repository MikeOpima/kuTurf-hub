import type { Pool, PoolClient } from "pg";
import { inTransaction } from "../db";
import { UserError } from "../errors";

export const STATS = ["goals", "yellows", "reds", "corners", "penalties", "subs"] as const;
export type Stat = (typeof STATS)[number];
export const SIDES = ["HOME", "AWAY"] as const;
export type SideName = (typeof SIDES)[number];
export const EVENT_KINDS = ["GOAL", "YELLOW", "RED"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export type MatchEvent = { side: SideName; kind: EventKind; minute: number | null; player: string | null };
export type Side = { team: string } & Record<Stat, number>;
export type Result = { home: Side; away: Side; events: MatchEvent[] };

export const MAX_STAT = 99;
const TOTAL_FOR = { GOAL: "goals", YELLOW: "yellows", RED: "reds" } as const;
const EVENT_NAMES = { GOAL: "goals", YELLOW: "yellow cards", RED: "red cards" } as const;

/** What the result form needs to know about a booking, or null if the turf has no such match. */
export async function getMatchForResult(pool: Pool, turfId: string, bookingId: string) {
  const { rows } = await pool.query<{
    bookingId: string; startsAt: Date; endsAt: Date; pitchName: string; hasStarted: boolean;
    teams: { name: string; players: string[] }[]; bookedFor: string | null;
  }>(
    `SELECT b.id AS "bookingId", b.starts_at AS "startsAt", b.ends_at AS "endsAt", p.name AS "pitchName",
            b.starts_at <= NOW() AS "hasStarted", b.customer_name AS "bookedFor",
            COALESCE((SELECT json_agg(json_build_object('name', bt.name, 'players',
                        COALESCE((SELECT json_agg(bp.name ORDER BY bp.id) FROM booking_players bp WHERE bp.team_id = bt.id), '[]'::json)
                      ) ORDER BY bt.id) FROM booking_teams bt WHERE bt.booking_id = b.id), '[]'::json) AS teams
     FROM bookings b JOIN pitches p ON p.id = b.pitch_id
     WHERE b.id = $1 AND p.turf_id = $2 AND b.status = 'CONFIRMED' AND b.booking_type <> 'MAINTENANCE'`,
    [bookingId, turfId],
  );
  return rows[0] ?? null;
}

export async function getResult(pool: Pool, bookingId: string): Promise<Result | null> {
  const [sides, events] = await Promise.all([
    pool.query<Side & { side: SideName }>(
      `SELECT s.side, t.name AS team, ${STATS.map((stat) => `s.${stat}`).join(", ")}
       FROM match_sides s JOIN teams t ON t.id = s.team_id WHERE s.booking_id = $1`,
      [bookingId],
    ),
    pool.query<MatchEvent>("SELECT side, kind, minute, player FROM match_events WHERE booking_id = $1 ORDER BY minute NULLS LAST, id", [bookingId]),
  ]);
  const home = sides.rows.find((row) => row.side === "HOME");
  const away = sides.rows.find((row) => row.side === "AWAY");
  return home && away ? { home, away, events: events.rows } : null;
}

function checkResult({ home, away, events }: Result, minutes: number): void {
  for (const { team } of [home, away]) {
    if (!team) throw new UserError("Enter both teams' names.");
    if (team.length > 80) throw new UserError("Keep team names under 81 characters.");
  }
  if (home.team.toLowerCase() === away.team.toLowerCase()) throw new UserError("Give each team a different name.");
  for (const event of events) {
    if (event.minute === null && !event.player) throw new UserError("Give each goal or card a minute, a player, or both.");
    if (event.minute !== null && event.minute > minutes) throw new UserError(`This match was ${minutes} minutes long. Check the minutes you entered.`);
    if (event.player && event.player.length > 80) throw new UserError("Keep player names under 81 characters.");
  }
  for (const [name, side] of [["HOME", home], ["AWAY", away]] as const) {
    for (const kind of EVENT_KINDS) {
      const listed = events.filter((event) => event.side === name && event.kind === kind).length;
      const total = side[TOTAL_FOR[kind]];
      if (listed > total) throw new UserError(`${side.team} has more ${EVENT_NAMES[kind]} listed (${listed}) than its total (${total}).`);
    }
  }
}

/**
 * Saves or replaces a match's result. A team is recognised by its name at this turf,
 * ignoring capitals, and is added the first time it appears.
 * Who may do this is up to the caller, which has already checked access to the turf.
 */
export async function saveResult(pool: Pool, turfId: string, userId: string, bookingId: string, result: Result): Promise<void> {
  await inTransaction(pool, (client) => writeResult(client, turfId, userId, bookingId, result));
}

/** saveResult, for a caller with its own transaction. */
export async function writeResult(client: PoolClient, turfId: string, userId: string, bookingId: string, result: Result): Promise<void> {
  const { rows } = await client.query<{ hasStarted: boolean; minutes: number }>(
    `SELECT b.starts_at <= NOW() AS "hasStarted", (EXTRACT(EPOCH FROM b.ends_at - b.starts_at) / 60)::int AS minutes
     FROM bookings b JOIN pitches p ON p.id = b.pitch_id
     WHERE b.id = $1 AND p.turf_id = $2 AND b.status = 'CONFIRMED' AND b.booking_type <> 'MAINTENANCE'
     FOR UPDATE OF b`,
    [bookingId, turfId],
  );
  if (!rows[0]) throw new UserError("There is no match to record here. It may have been cancelled.");
  if (!rows[0].hasStarted) throw new UserError("You can enter the result once the match has started.");
  checkResult(result, rows[0].minutes);

  const sides = [{ side: "HOME", ...result.home }, { side: "AWAY", ...result.away }];
  // Always in name order, so two results saved together can't deadlock.
  const ids = new Map<string, string>();
  for (const name of sides.map((side) => side.team).sort((a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1))) {
    const team = await client.query<{ id: string }>(
      `INSERT INTO teams (turf_id, name) VALUES ($1, $2)
       ON CONFLICT (turf_id, LOWER(name)) DO UPDATE SET name = teams.name RETURNING id`,
      [turfId, name],
    );
    ids.set(name, team.rows[0].id);
  }
  await client.query("DELETE FROM match_results WHERE booking_id = $1", [bookingId]);
  await client.query("INSERT INTO match_results (booking_id, recorded_by) VALUES ($1, $2)", [bookingId, userId]);
  for (const side of sides) {
    await client.query(
      `INSERT INTO match_sides (booking_id, side, team_id, ${STATS.join(", ")}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [bookingId, side.side, ids.get(side.team), ...STATS.map((stat) => side[stat])],
    );
  }
  for (const { side, kind, minute, player } of result.events) {
    await client.query("INSERT INTO match_events (booking_id, side, kind, minute, player) VALUES ($1, $2, $3, $4, $5)", [bookingId, side, kind, minute, player]);
  }
}

export async function deleteResult(pool: Pool, turfId: string, bookingId: string): Promise<void> {
  await pool.query(
    `DELETE FROM match_results r USING bookings b JOIN pitches p ON p.id = b.pitch_id
     WHERE r.booking_id = $1 AND b.id = r.booking_id AND p.turf_id = $2`,
    [bookingId, turfId],
  );
}
