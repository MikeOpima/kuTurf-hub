import type { Pool, PoolClient } from "pg";
import { checkNewPassword, type TurfRole } from "../auth/accounts";
import { hashPassword } from "../auth/password";
import { inTransaction } from "../db";
import { UserError } from "../errors";

const UNIQUE_VIOLATION = "23505";
const isUniqueViolation = (error: unknown) => (error as { code?: string }).code === UNIQUE_VIOLATION;

export const PITCH_SIZES = ["5_A_SIDE", "7_A_SIDE", "11_A_SIDE"] as const;
export type Pitch = {
  id: string;
  name: string;
  size: (typeof PITCH_SIZES)[number];
  defaultPriceUgx: number;
  depositPercent: number;
  hasFloodlights: boolean;
  isActive: boolean;
};
export type TurfDetails = {
  name: string;
  location: string;
  mapUrl: string | null;
  contactPhone: string | null;
  cancellationNoticeHours: number;
};
export type NewMember = { fullName: string; phone: string; temporaryPassword: string; role: TurfRole };
/** The name on the account, when the phone number already had one. */
export type Added = { existingAccount: string | null };
export type Member = { userId: string; fullName: string; phone: string; role: TurfRole };

const slugify = (name: string) =>
  name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 70).replace(/^-|-$/g, "") || "turf";

/**
 * Someone who already has an account is added with it, and keeps their own
 * password: otherwise one turf could take over another turf's staff account.
 */
async function insertMember(client: PoolClient, turfId: string, member: NewMember): Promise<Added> {
  const found = await client.query<{ id: string; full_name: string }>("SELECT id, full_name FROM users WHERE phone_msisdn = $1", [member.phone]);
  let userId = found.rows[0]?.id;
  if (!userId) {
    const hash = await hashPassword(checkNewPassword(member.temporaryPassword));
    const created = await client.query<{ id: string }>(
      `INSERT INTO users (full_name, phone_msisdn, password_hash, must_change_password)
       VALUES ($1, $2, $3, TRUE) RETURNING id`,
      [member.fullName, member.phone, hash],
    );
    userId = created.rows[0].id;
  }
  await client.query("INSERT INTO turf_members (turf_id, user_id, role) VALUES ($1, $2, $3)", [turfId, userId, member.role]);
  return { existingAccount: found.rows[0]?.full_name ?? null };
}

export async function createTurf(
  pool: Pool,
  name: string,
  location: string,
  admin: Omit<NewMember, "role">,
): Promise<Added> {
  return inTransaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('turf-slug', 0))");
    const base = slugify(name);
    const used = new Set(
      (await client.query<{ slug: string }>("SELECT slug FROM turfs WHERE slug LIKE $1", [`${base}%`])).rows.map((r) => r.slug),
    );
    let slug = base;
    for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
    const { rows } = await client.query<{ id: string }>(
      "INSERT INTO turfs (name, slug, location_name) VALUES ($1, $2, $3) RETURNING id",
      [name, slug, location],
    );
    return insertMember(client, rows[0].id, { ...admin, role: "ADMIN" });
  });
}

export async function getTurfDetails(pool: Pool, turfId: string): Promise<TurfDetails> {
  const { rows } = await pool.query<TurfDetails>(
    `SELECT name, location_name AS location, map_url AS "mapUrl", contact_phone AS "contactPhone",
            cancellation_notice_hours AS "cancellationNoticeHours" FROM turfs WHERE id = $1`,
    [turfId],
  );
  return rows[0];
}

export async function updateTurf(pool: Pool, turfId: string, d: TurfDetails): Promise<void> {
  await pool.query(
    `UPDATE turfs SET name = $2, location_name = $3, map_url = $4, contact_phone = $5,
       cancellation_notice_hours = $6 WHERE id = $1`,
    [turfId, d.name, d.location, d.mapUrl, d.contactPhone, d.cancellationNoticeHours],
  );
}

export async function listMembers(pool: Pool, turfId: string): Promise<Member[]> {
  const { rows } = await pool.query<Member>(
    `SELECT u.id AS "userId", u.full_name AS "fullName", u.phone_msisdn AS phone, m.role
     FROM turf_members m JOIN users u ON u.id = m.user_id
     WHERE m.turf_id = $1 ORDER BY m.role, u.full_name`,
    [turfId],
  );
  return rows;
}

export async function addMember(pool: Pool, turfId: string, member: NewMember): Promise<Added> {
  try {
    return await inTransaction(pool, (client) => insertMember(client, turfId, member));
  } catch (error) {
    if (isUniqueViolation(error)) throw new UserError("That person is already on this turf's team.");
    throw error;
  }
}

export async function removeMember(pool: Pool, turfId: string, userId: string): Promise<void> {
  await inTransaction(pool, async (client) => {
    // Locks the turf so two admins can't remove each other at the same moment.
    await client.query("SELECT 1 FROM turfs WHERE id = $1 FOR UPDATE", [turfId]);
    await client.query("DELETE FROM turf_members WHERE turf_id = $1 AND user_id = $2", [turfId, userId]);
    const admins = await client.query("SELECT 1 FROM turf_members WHERE turf_id = $1 AND role = 'ADMIN' LIMIT 1", [turfId]);
    if (!admins.rowCount) throw new UserError("A turf needs at least one admin. Add another before removing this one.");
  });
}

/** For platform admins, while there is no SMS reset. Signs the person out everywhere. */
export async function resetPassword(pool: Pool, phone: string, temporaryPassword: string): Promise<void> {
  const hash = await hashPassword(checkNewPassword(temporaryPassword));
  await inTransaction(pool, async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `UPDATE users SET password_hash = $2, must_change_password = TRUE
       WHERE phone_msisdn = $1 AND NOT is_platform_admin RETURNING id`,
      [phone, hash],
    );
    if (!rows[0]) throw new UserError("No turf admin or staff member has that phone number.");
    await client.query("DELETE FROM sessions WHERE user_id = $1", [rows[0].id]);
  });
}

const SELECT_PITCH = `
  SELECT id, name, pitch_size AS size, default_price_ugx AS "defaultPriceUgx", deposit_percent AS "depositPercent",
         has_floodlights AS "hasFloodlights", is_active AS "isActive" FROM pitches WHERE turf_id = $1`;

export async function listPitches(pool: Pool, turfId: string): Promise<Pitch[]> {
  return (await pool.query<Pitch>(`${SELECT_PITCH} ORDER BY name`, [turfId])).rows;
}

export async function getPitch(pool: Pool, turfId: string, pitchId: string): Promise<Pitch | null> {
  return (await pool.query<Pitch>(`${SELECT_PITCH} AND id = $2`, [turfId, pitchId])).rows[0] ?? null;
}

/** Creates the pitch when there is no id. */
export async function savePitch(pool: Pool, turfId: string, pitchId: string | null, p: Omit<Pitch, "id">): Promise<string> {
  const values = [turfId, p.name, p.size, p.defaultPriceUgx, p.depositPercent, p.hasFloodlights, p.isActive];
  try {
    const { rows } = pitchId
      ? await pool.query<{ id: string }>(
          `UPDATE pitches SET name = $2, pitch_size = $3, default_price_ugx = $4, deposit_percent = $5,
             has_floodlights = $6, is_active = $7 WHERE turf_id = $1 AND id = $8 RETURNING id`,
          [...values, pitchId],
        )
      : await pool.query<{ id: string }>(
          `INSERT INTO pitches (turf_id, name, pitch_size, default_price_ugx, deposit_percent, has_floodlights, is_active)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
          values,
        );
    if (!rows[0]) throw new UserError("That pitch no longer exists.");
    return rows[0].id;
  } catch (error) {
    if (isUniqueViolation(error)) throw new UserError("This turf already has a pitch with that name.");
    throw error;
  }
}
