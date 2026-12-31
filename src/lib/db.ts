import { Pool } from "pg";

// Next.js reloads modules in development; reuse one pool instead of leaking them.
const globalForDb = globalThis as unknown as { pool?: Pool };

export function getPool(): Pool {
  if (!globalForDb.pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set");
    globalForDb.pool = new Pool({ connectionString });
  }
  return globalForDb.pool;
}
