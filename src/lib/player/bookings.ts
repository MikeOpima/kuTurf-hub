import type { Pool } from "pg";
import { getOpenSlot } from "../admin/calendar";
import { reserve } from "../bookings/reserve";
import { depositFor, oweCancellationRefunds, PAID_UGX } from "../payments/core";
import { inTransaction } from "../db";
import { UserError } from "../errors";
import { addDays, isDate, kampalaDate } from "../time";

export const BOOKING_WINDOW_DAYS = 30;
export const MAX_TEAMS = 4;
export const MAX_PLAYERS = 30;

export type PublicTurf = { id: string; slug: string; name: string; location: string; mapUrl: string | null; contactPhone: string | null };
export type Team = { name: string; players: string[] };
export type Match = {
  id: string;
  status: "HELD" | "CONFIRMED" | "CANCELLED" | "EXPIRED";
  startsAt: Date;
  endsAt: Date;
  bookedBy: string;
  pitchName: string;
  turf: Omit<PublicTurf, "id">;
  teams: Team[];
};
export type OwnMatch = Match & {
  totalUgx: number; depositUgx: number; paidUgx: number; refundDueUgx: number; refundPaidUgx: number;
  holdExpiresAt: Date | null; lastPayment: "PENDING" | "SUCCESSFUL" | "FAILED" | null; hasOpenPayment: boolean; shareToken: string; cancellationNoticeHours: number; canCancel: boolean };

const TURF_COLUMNS = `t.id, t.slug, t.name, t.location_name AS location, t.map_url AS "mapUrl", t.contact_phone AS "contactPhone"`;

export async function listPublicTurfs(pool: Pool): Promise<PublicTurf[]> {
  return (await pool.query<PublicTurf>(`SELECT ${TURF_COLUMNS} FROM turfs t WHERE t.is_active ORDER BY t.name`)).rows;
}

export async function findTurf(pool: Pool, slug: string): Promise<PublicTurf | null> {
  return (await pool.query<PublicTurf>(`SELECT ${TURF_COLUMNS} FROM turfs t WHERE t.slug = $1 AND t.is_active`, [slug])).rows[0] ?? null;
}

export function isBookableDate(value: unknown): value is string {
  const today = kampalaDate(new Date());
  return isDate(value) && value >= today && value <= addDays(today, BOOKING_WINDOW_DAYS);
}

/** A slot a player may book, or a UserError saying why not. */
export async function getBookableSlot(pool: Pool, turfId: string, slotId: string, date: string) {
  if (!isBookableDate(date)) throw new UserError(`Choose a day in the next ${BOOKING_WINDOW_DAYS} days.`);
  const slot = await getOpenSlot(pool, turfId, slotId, date);
  if (slot.hasStarted) throw new UserError("That time slot has already started.");
  return slot;
}

/** Holds the slot while a deposit is paid. With payOnline off, or no deposit to pay, it is confirmed at once. */
export async function bookSlot(
  pool: Pool,
  turfId: string,
  userId: string,
  booking: { slotId: string; date: string; teams: Team[]; payOnline: boolean },
): Promise<{ id: string; held: boolean }> {
  const teams = checkTeams(booking.teams);
  const slot = await getBookableSlot(pool, turfId, booking.slotId, booking.date);
  const depositUgx = booking.payOnline ? depositFor(slot.priceUgx, slot.depositPercent) : 0;
  const held = depositUgx > 0;
  const { id } = await reserve(pool, {
    type: "ONLINE",
    hold: held,
    bookedBy: userId,
    createdBy: userId,
    pitchId: slot.pitchId,
    startsAt: slot.startsAt,
    endsAt: slot.endsAt,
    totalUgx: slot.priceUgx,
    depositUgx,
  });
  await saveTeams(pool, userId, id, teams);
  return { id, held };
}

export function checkTeams(teams: Team[]): Team[] {
  const kept = teams.filter((team) => team.name || team.players.length);
  if (!kept.length) throw new UserError("Enter at least one team.");
  if (kept.length > MAX_TEAMS) throw new UserError(`Add at most ${MAX_TEAMS} teams.`);
  for (const team of kept) {
    if (!team.name) throw new UserError("Give every team with players a name.");
    if (team.name.length > 80) throw new UserError("Keep team names under 81 characters.");
    if (team.players.length > MAX_PLAYERS) throw new UserError(`Add at most ${MAX_PLAYERS} players to a team.`);
    if (team.players.some((player) => player.length > 80)) throw new UserError("Keep player names under 81 characters.");
  }
  if (new Set(kept.map((team) => team.name)).size < kept.length) throw new UserError("Give each team a different name.");
  return kept;
}

/** Replaces the whole line-up. */
export async function saveTeams(pool: Pool, userId: string, bookingId: string, input: Team[]): Promise<void> {
  const teams = checkTeams(input);
  await inTransaction(pool, async (client) => {
    const own = await client.query(
      "SELECT 1 FROM bookings WHERE id = $1 AND booked_by = $2 AND status IN ('HELD', 'CONFIRMED') FOR UPDATE",
      [bookingId, userId],
    );
    if (!own.rowCount) throw new UserError("This booking can't be changed any more.");
    await client.query("DELETE FROM booking_teams WHERE booking_id = $1", [bookingId]);
    for (const team of teams) {
      const { rows } = await client.query("INSERT INTO booking_teams (booking_id, name) VALUES ($1, $2) RETURNING id", [bookingId, team.name]);
      await client.query(
        "INSERT INTO booking_players (team_id, name) SELECT $1, name FROM unnest($2::text[]) WITH ORDINALITY AS p(name, n) ORDER BY n",
        [rows[0].id, team.players],
      );
    }
  });
}

const CAN_CANCEL = "(b.status = 'CONFIRMED' AND b.starts_at - make_interval(hours => t.cancellation_notice_hours) > NOW())";
const SELECT_MATCH = `
  SELECT b.id, CASE WHEN b.status = 'HELD' AND b.hold_expires_at <= NOW() THEN 'EXPIRED' ELSE b.status END AS status,
         b.deposit_ugx AS "depositUgx", ${PAID_UGX} AS "paidUgx", b.hold_expires_at AS "holdExpiresAt",
         (SELECT COALESCE(SUM(amount_ugx), 0)::int FROM refunds WHERE booking_id = b.id AND status = 'DUE') AS "refundDueUgx",
         (SELECT COALESCE(SUM(amount_ugx), 0)::int FROM refunds WHERE booking_id = b.id AND status = 'PAID') AS "refundPaidUgx",
         (SELECT status FROM payments WHERE booking_id = b.id AND method <> 'CASH' ORDER BY id DESC LIMIT 1) AS "lastPayment",
         EXISTS (SELECT 1 FROM payments WHERE booking_id = b.id AND status = 'PENDING' AND created_at > NOW() - INTERVAL '2 minutes') AS "hasOpenPayment",
         b.starts_at AS "startsAt", b.ends_at AS "endsAt", u.full_name AS "bookedBy",
         p.name AS "pitchName", b.total_ugx AS "totalUgx", b.share_token AS "shareToken",
         t.cancellation_notice_hours AS "cancellationNoticeHours", ${CAN_CANCEL} AS "canCancel",
         json_build_object('slug', t.slug, 'name', t.name, 'location', t.location_name,
                           'mapUrl', t.map_url, 'contactPhone', t.contact_phone) AS turf,
         COALESCE((SELECT json_agg(json_build_object('name', bt.name, 'players',
                     COALESCE((SELECT json_agg(bp.name ORDER BY bp.id) FROM booking_players bp WHERE bp.team_id = bt.id), '[]'::json)
                   ) ORDER BY bt.id) FROM booking_teams bt WHERE bt.booking_id = b.id), '[]'::json) AS teams
  FROM bookings b JOIN pitches p ON p.id = b.pitch_id JOIN turfs t ON t.id = p.turf_id JOIN users u ON u.id = b.booked_by
  WHERE b.booking_type = 'ONLINE'`;

export async function listOwnMatches(pool: Pool, userId: string): Promise<OwnMatch[]> {
  return (await pool.query<OwnMatch>(`${SELECT_MATCH} AND b.booked_by = $1 AND (b.status IN ('CONFIRMED', 'CANCELLED') OR b.hold_expires_at > NOW()
         OR EXISTS (SELECT 1 FROM refunds WHERE booking_id = b.id)) ORDER BY b.starts_at DESC LIMIT 100`, [userId])).rows;
}

export async function getOwnMatch(pool: Pool, userId: string, bookingId: string): Promise<OwnMatch | null> {
  return (await pool.query<OwnMatch>(`${SELECT_MATCH} AND b.booked_by = $1 AND b.id = $2`, [userId, bookingId])).rows[0] ?? null;
}

/** What anyone with the link sees. Leaves out the price, phone number and the owner's controls. */
export async function getSharedMatch(pool: Pool, token: string): Promise<Match | null> {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(token)) return null;
  const match = (await pool.query<OwnMatch>(`${SELECT_MATCH} AND b.share_token = $1`, [token])).rows[0];
  if (!match) return null;
  const { id, status, startsAt, endsAt, bookedBy, pitchName, turf, teams } = match;
  return { id, status, startsAt, endsAt, bookedBy, pitchName, turf, teams };
}

/** The deposit isn't refundable; anything paid above it is owed back. */
export async function cancelOwnBooking(pool: Pool, userId: string, bookingId: string): Promise<void> {
  await inTransaction(pool, async (client) => {
  const { rowCount } = await client.query(
    `UPDATE bookings b SET status = 'CANCELLED', cancelled_at = NOW(), cancelled_by = $1
     FROM pitches p JOIN turfs t ON t.id = p.turf_id
     WHERE p.id = b.pitch_id AND b.id = $2 AND b.booked_by = $1 AND ${CAN_CANCEL}`,
    [userId, bookingId],
  );
  if (!rowCount) throw new UserError("It's too late to cancel this booking here. Call the turf instead.");
  await oweCancellationRefunds(client, bookingId, true);
  });
}

/** Makes the old link and QR code stop working. */
export async function replaceShareLink(pool: Pool, userId: string, bookingId: string): Promise<void> {
  await pool.query("UPDATE bookings SET share_token = gen_random_uuid() WHERE id = $1 AND booked_by = $2", [bookingId, userId]);
}
