import { runner } from "node-pg-migrate";
import { Pool } from "pg";

/** Wipes the test database, applies every migration and returns a pool. */
export async function freshDatabase(): Promise<Pool> {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  if (!databaseUrl) throw new Error("TEST_DATABASE_URL is not set");
  if (!new URL(databaseUrl).pathname.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must name a database ending in _test, because tests wipe it");
  }
  const pool = new Pool({ connectionString: databaseUrl, max: 20 });
  await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public");
  await runner({ databaseUrl, dir: "migrations", direction: "up", migrationsTable: "pgmigrations", log: () => {} });
  return pool;
}
