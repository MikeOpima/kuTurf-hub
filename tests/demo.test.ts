import type { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { listFreeSlots } from "@/lib/admin/calendar";
import { getStartPage, signIn } from "@/lib/auth/accounts";
import { isDemoReady, setUpDemo } from "@/lib/demo";
import { getTeamStats, listTeams } from "@/lib/stats/teams";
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

  const [team] = await listTeams(pool, rows[0].id);
  expect(team).toMatchObject({ name: "Nile Rovers", played: 6 });
  expect((await getTeamStats(pool, team.token))!.scorers[0]).toEqual({ player: "Okello", goals: 5 });
});

test("a demo from before results existed can be topped up", async () => {
  await pool.query("DELETE FROM payments; DELETE FROM bookings; DELETE FROM teams");
  expect(await isDemoReady(pool)).toBe(false);
  await setUpDemo(pool, "demo-password");
  expect(await isDemoReady(pool)).toBe(true);
  expect((await pool.query("SELECT 1 FROM users")).rowCount).toBe(3);
});
