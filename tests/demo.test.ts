import type { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { listFreeSlots } from "@/lib/admin/calendar";
import { getStartPage, signIn } from "@/lib/auth/accounts";
import { isDemoReady, setUpDemo } from "@/lib/demo";
import { addDays, kampalaDate } from "@/lib/time";
import { freshDatabase } from "./helpers/database";

let pool: Pool;
beforeAll(async () => {
  pool = await freshDatabase();
});
afterAll(() => pool.end());

test("sets up once, even when pressed twice, with working accounts and free times", async () => {
  expect(await isDemoReady(pool)).toBe(false);
  await Promise.all([setUpDemo(pool, "demo-password"), setUpDemo(pool, "demo-password")]);
  expect(await isDemoReady(pool)).toBe(true);

  const { rows } = await pool.query("SELECT id FROM turfs ORDER BY id");
  expect(rows).toHaveLength(2);
  expect(await listFreeSlots(pool, rows[0].id, addDays(kampalaDate(new Date()), 1))).toHaveLength(28);
  expect(await getStartPage(pool, await signIn(pool, "256700000002", "demo-password"))).toBe("/admin");
  expect(await getStartPage(pool, await signIn(pool, "256700000003", "demo-password"))).toBe("/bookings");
});
