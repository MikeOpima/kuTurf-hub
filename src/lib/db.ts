import { Pool, type PoolClient } from "pg";

// Next.js reloads modules in development; reuse one pool instead of leaking them.
const globalForDb = globalThis as unknown as { pool?: Pool };

/** In pages, await params or cookies first: the build runs each page up to that point, with no database. */
export function getPool(): Pool {
  if (!globalForDb.pool) {
    const connectionString = process.env.DATABASE_URL || process.env.NETLIFY_DB_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set");
    globalForDb.pool = new Pool({ connectionString });
    // A database that sleeps or restarts drops idle connections. Unheard, that error would stop the server.
    globalForDb.pool.on("error", (error) => console.error("Lost an idle database connection:", error.message));
  }
  return globalForDb.pool;
}

export async function inTransaction<T>(
  pool: Pool,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
