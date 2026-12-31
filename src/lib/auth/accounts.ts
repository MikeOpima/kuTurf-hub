import { createHash, randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { inTransaction } from "../db";
import { UserError } from "../errors";
import { hashPassword, verifyPassword } from "./password";

export const SESSION_DAYS = 14;
const MAX_FAILURES = 10;
const FAILURE_WINDOW = "15 minutes";

export type User = { id: string; fullName: string; phone: string; isPlatformAdmin: boolean; mustChangePassword: boolean };
export type TurfRole = "ADMIN" | "STAFF";
export type TurfAccess = { id: string; name: string; role: TurfRole };

const hashToken = (token: string) => createHash("sha256").update(token).digest();

export function checkNewPassword(password: string): string {
  if (password.length < 8) throw new UserError("Use a password of at least 8 characters.");
  if (password.length > 200) throw new UserError("Use a password of at most 200 characters.");
  return password;
}

/** Creates a player's account and signs them in. */
export async function signUp(pool: Pool, fullName: string, phone: string, password: string): Promise<string> {
  const hash = await hashPassword(checkNewPassword(password));
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO users (full_name, phone_msisdn, password_hash) VALUES ($1, $2, $3)
     ON CONFLICT (phone_msisdn) DO NOTHING RETURNING id`,
    [fullName, phone, hash],
  );
  if (!rows[0]) throw new UserError("That phone number already has an account. Sign in instead.");
  return createSession(pool, rows[0].id);
}

/** Turf teams start at their turfs, players at their bookings. */
export async function getStartPage(pool: Pool, token: string): Promise<string> {
  const user = await findSessionUser(pool, token);
  return user && (await listTurfs(pool, user)).length + Number(user.isPlatformAdmin) > 0 ? "/admin" : "/bookings";
}

async function createSession(pool: Pool, userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await pool.query("DELETE FROM sessions WHERE user_id = $1 AND expires_at <= NOW()", [userId]);
  await pool.query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, NOW() + make_interval(days => $3))",
    [hashToken(token), userId, SESSION_DAYS],
  );
  return token;
}

/** Returns a new session token, or throws a UserError. */
export async function signIn(pool: Pool, phone: string, password: string): Promise<string> {
  const failures = await pool.query<{ count: number }>(
    `SELECT COUNT(*)::int AS count FROM failed_sign_ins
     WHERE phone_msisdn = $1 AND attempted_at > NOW() - $2::interval`,
    [phone, FAILURE_WINDOW],
  );
  if (failures.rows[0].count >= MAX_FAILURES) {
    throw new UserError("Too many wrong passwords. Wait 15 minutes and try again.");
  }
  const { rows } = await pool.query<{ id: string; password_hash: string }>(
    "SELECT id, password_hash FROM users WHERE phone_msisdn = $1 AND is_active",
    [phone],
  );
  const correct = await verifyPassword(password, rows[0]?.password_hash ?? null);
  if (!correct) {
    await pool.query("DELETE FROM failed_sign_ins WHERE attempted_at <= NOW() - $1::interval", [FAILURE_WINDOW]);
    await pool.query("INSERT INTO failed_sign_ins (phone_msisdn) VALUES ($1)", [phone]);
    throw new UserError("That phone number and password don't match.");
  }
  await pool.query("DELETE FROM failed_sign_ins WHERE phone_msisdn = $1", [phone]);
  return createSession(pool, rows[0].id);
}

export async function findSessionUser(pool: Pool, token: string): Promise<User | null> {
  const { rows } = await pool.query<User>(
    `SELECT u.id, u.full_name AS "fullName", u.phone_msisdn AS phone, u.is_platform_admin AS "isPlatformAdmin",
            u.must_change_password AS "mustChangePassword"
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > NOW() AND u.is_active`,
    [hashToken(token)],
  );
  return rows[0] ?? null;
}

export async function endSession(pool: Pool, token: string): Promise<void> {
  await pool.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
}

/** Changes the password, signs out every device and returns a fresh session token. */
export async function changePassword(pool: Pool, userId: string, current: string, next: string): Promise<string> {
  checkNewPassword(next);
  if (next === current) throw new UserError("Choose a password that is different from the current one.");
  const { rows } = await pool.query("SELECT password_hash FROM users WHERE id = $1", [userId]);
  if (!(await verifyPassword(current, rows[0].password_hash))) {
    throw new UserError("Your current password isn't right.");
  }
  const hash = await hashPassword(next);
  await inTransaction(pool, async (client) => {
    await client.query("UPDATE users SET password_hash = $2, must_change_password = FALSE WHERE id = $1", [userId, hash]);
    await client.query("DELETE FROM sessions WHERE user_id = $1", [userId]);
  });
  return createSession(pool, userId);
}

/** Platform admins act as an admin of every turf, so they can help operators. */
export async function getTurfAccess(pool: Pool, user: User, turfId: string): Promise<TurfAccess | null> {
  const { rows } = await pool.query<{ id: string; name: string; role: TurfRole | null }>(
    `SELECT t.id, t.name, m.role FROM turfs t
     LEFT JOIN turf_members m ON m.turf_id = t.id AND m.user_id = $2
     WHERE t.id = $1`,
    [turfId, user.id],
  );
  const turf = rows[0];
  const role = user.isPlatformAdmin ? "ADMIN" : turf?.role;
  return turf && role ? { id: turf.id, name: turf.name, role } : null;
}

export async function listTurfs(pool: Pool, user: User): Promise<(TurfAccess & { location: string })[]> {
  const { rows } = await pool.query(
    `SELECT t.id, t.name, t.location_name AS location,
            CASE WHEN $2 THEN 'ADMIN' ELSE m.role END AS role
     FROM turfs t LEFT JOIN turf_members m ON m.turf_id = t.id AND m.user_id = $1
     WHERE $2 OR m.user_id IS NOT NULL ORDER BY t.name`,
    [user.id, user.isPlatformAdmin],
  );
  return rows;
}
