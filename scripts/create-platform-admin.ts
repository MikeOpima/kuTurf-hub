// Creates the first KuTurf Hub admin, or gives an existing one a new password.
// Usage: DATABASE_URL=... npm run create-platform-admin -- "Full Name" 256772123456
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { hashPassword } from "../src/lib/auth/password.ts";

const [fullName, phone] = process.argv.slice(2);
if (!process.env.DATABASE_URL || !fullName || !/^256\d{9}$/.test(phone ?? "")) {
  console.error('Usage: DATABASE_URL=... npm run create-platform-admin -- "Full Name" 256772123456');
  process.exit(1);
}
const password = randomBytes(9).toString("base64url");
const client = new Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const { rows } = await client.query(
    `INSERT INTO users (full_name, phone_msisdn, password_hash, is_platform_admin, must_change_password)
     VALUES ($1, $2, $3, TRUE, TRUE)
     ON CONFLICT (phone_msisdn) DO UPDATE
       SET password_hash = EXCLUDED.password_hash, is_platform_admin = TRUE, must_change_password = TRUE
     RETURNING id`,
    [fullName, phone, await hashPassword(password)],
  );
  await client.query("DELETE FROM sessions WHERE user_id = $1", [rows[0].id]);
  console.log(`Sign in with ${phone} and this temporary password: ${password}`);
} finally {
  await client.end();
}
