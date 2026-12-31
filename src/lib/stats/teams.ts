import type { Pool } from "pg";
import { STATS, type MatchEvent, type Side, type SideName } from "./results";

/** A team counts as a regular, and its stats show, from this many recorded matches at one turf. */
export const REGULAR_AFTER = 3;
export const RECENT_MATCHES = 10;

// Counts only matches that still stand.
const PLAYED = `(SELECT COUNT(*)::int FROM match_sides s JOIN bookings b ON b.id = s.booking_id
                 WHERE s.team_id = t.id AND b.status = 'CONFIRMED')`;

export type TeamListing = { name: string; token: string; played: number };

/** Every team with a recorded match at the turf, most frequent first. */
export async function listTeams(pool: Pool, turfId: string): Promise<TeamListing[]> {
  const { rows } = await pool.query<TeamListing>(
    `SELECT * FROM (SELECT t.name, t.share_token AS token, ${PLAYED} AS played FROM teams t WHERE t.turf_id = $1) x
     WHERE played > 0 ORDER BY played DESC, name`,
    [turfId],
  );
  return rows;
}

/**
 * The regular teams to link to from a match's page. Before the result is in, a name alone
 * proves nothing, so the person who booked must have booked a match for that team before.
 */
export async function listRegularsInMatch(pool: Pool, bookingId: string): Promise<TeamListing[]> {
  const { rows } = await pool.query<TeamListing>(
    `SELECT * FROM (
       SELECT t.name, t.share_token AS token, ${PLAYED} AS played
       FROM bookings m JOIN pitches p ON p.id = m.pitch_id JOIN teams t ON t.turf_id = p.turf_id
       WHERE m.id = $1 AND m.status = 'CONFIRMED' AND (
         EXISTS (SELECT 1 FROM match_sides s WHERE s.booking_id = m.id AND s.team_id = t.id)
         OR (NOT EXISTS (SELECT 1 FROM match_results r WHERE r.booking_id = m.id)
             AND EXISTS (SELECT 1 FROM booking_teams bt WHERE bt.booking_id = m.id AND LOWER(bt.name) = LOWER(t.name))
             AND EXISTS (SELECT 1 FROM match_sides s JOIN bookings b ON b.id = s.booking_id
                         WHERE s.team_id = t.id AND b.booked_by = m.booked_by AND b.status = 'CONFIRMED')))
     ) x WHERE played >= $2 ORDER BY name`,
    [bookingId, REGULAR_AFTER],
  );
  return rows;
}

export type TeamMatch = {
  id: string; startsAt: Date; minutes: number; side: SideName; home: Side; away: Side; events: MatchEvent[];
};
export type TeamStats = {
  name: string;
  turfName: string;
  turfSlug: string;
  played: number; won: number; drawn: number; lost: number;
  /** Totals over every match, for this team and for its opponents. */
  own: Omit<Side, "team">;
  against: Omit<Side, "team">;
  scorers: { player: string; goals: number }[];
  /** Newest first. */
  matches: TeamMatch[];
};

const sums = (alias: string) => `json_build_object(${STATS.map((stat) => `'${stat}', COALESCE(SUM(${alias}.${stat}), 0)::int`).join(", ")})`;
const side = (alias: string) => `json_build_object('team', ${alias}t.name, ${STATS.map((stat) => `'${stat}', ${alias}.${stat}`).join(", ")})`;

/** A regular team's record at its turf, or null if the link is wrong or it hasn't played enough yet. */
export async function getTeamStats(pool: Pool, token: string): Promise<TeamStats | null> {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(token)) return null;
  const team = (
    await pool.query<{ id: string; name: string; turfName: string; turfSlug: string }>(
      `SELECT t.id, t.name, f.name AS "turfName", f.slug AS "turfSlug" FROM teams t JOIN turfs f ON f.id = t.turf_id WHERE t.share_token = $1`,
      [token],
    )
  ).rows[0];
  if (!team) return null;
  const [totals, scorers, matches] = await Promise.all([
    pool.query<Pick<TeamStats, "played" | "won" | "drawn" | "lost" | "own" | "against">>(
      `SELECT COUNT(*)::int AS played,
              COUNT(*) FILTER (WHERE me.goals > them.goals)::int AS won,
              COUNT(*) FILTER (WHERE me.goals = them.goals)::int AS drawn,
              COUNT(*) FILTER (WHERE me.goals < them.goals)::int AS lost,
              ${sums("me")} AS own, ${sums("them")} AS against
       FROM match_sides me JOIN match_sides them ON them.booking_id = me.booking_id AND them.side <> me.side
       JOIN bookings b ON b.id = me.booking_id
       WHERE me.team_id = $1 AND b.status = 'CONFIRMED'`,
      [team.id],
    ),
    pool.query<{ player: string; goals: number }>(
      `SELECT MIN(e.player) AS player, COUNT(*)::int AS goals
       FROM match_events e JOIN match_sides s ON s.booking_id = e.booking_id AND s.side = e.side
       JOIN bookings b ON b.id = e.booking_id
       WHERE s.team_id = $1 AND e.kind = 'GOAL' AND e.player IS NOT NULL AND b.status = 'CONFIRMED'
       GROUP BY LOWER(e.player) ORDER BY goals DESC, player LIMIT 5`,
      [team.id],
    ),
    pool.query<TeamMatch>(
      `SELECT b.id, b.starts_at AS "startsAt", (EXTRACT(EPOCH FROM b.ends_at - b.starts_at) / 60)::int AS minutes, me.side,
              ${side("h")} AS home, ${side("a")} AS away,
              COALESCE((SELECT json_agg(json_build_object('side', e.side, 'kind', e.kind, 'minute', e.minute, 'player', e.player)
                                        ORDER BY e.minute NULLS LAST, e.id)
                        FROM match_events e WHERE e.booking_id = b.id), '[]'::json) AS events
       FROM match_sides me JOIN bookings b ON b.id = me.booking_id
       JOIN match_sides h ON h.booking_id = b.id AND h.side = 'HOME' JOIN teams ht ON ht.id = h.team_id
       JOIN match_sides a ON a.booking_id = b.id AND a.side = 'AWAY' JOIN teams at ON at.id = a.team_id
       WHERE me.team_id = $1 AND b.status = 'CONFIRMED' ORDER BY b.starts_at DESC LIMIT $2`,
      [team.id, RECENT_MATCHES],
    ),
  ]);
  if (totals.rows[0].played < REGULAR_AFTER) return null;
  return { name: team.name, turfName: team.turfName, turfSlug: team.turfSlug, ...totals.rows[0], scorers: scorers.rows, matches: matches.rows };
}
