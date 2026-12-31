import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// OWASP's recommended scrypt cost, about 128 MB per check.
const COST = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };
const KEY_LENGTH = 32;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, KEY_LENGTH, COST, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

/** With no stored hash it still does the work, so timing doesn't reveal who has an account. */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  const [scheme, salt, key] = stored?.split("$") ?? [];
  const valid = scheme === "scrypt" && Boolean(salt) && Boolean(key);
  const actual = await derive(password, valid ? Buffer.from(salt, "base64") : Buffer.alloc(16));
  if (!valid) return false;
  const expected = Buffer.from(key, "base64");
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}
