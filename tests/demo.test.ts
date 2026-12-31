import type { Pool } from "pg";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { listFreeSlots } from "@/lib/admin/calendar";
import { getStartPage, signIn, signUp } from "@/lib/auth/accounts";
import { demoPassword, prepareDemo } from "@/lib/demo";
import { getTeamStats, listTeams } from "@/lib/stats/teams";
import { addDays, kampalaDate } from "@/lib/time";
import { freshDatabase } from "./helpers/database";

const [HUB_ADMIN, TURF_ADMIN, PLAYER] = ["256700000001", "256700000002", "256700000003"];
let pool: Pool;
beforeAll(async () => {
  pool = await freshDatabase();
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => pool.end());

test("does nothing without a long enough password", async () => {
  for (const password of ["", "short"]) {
    vi.stubEnv("DEMO_PASSWORD", password);
    expect(demoPassword()).toBeNull();
    await prepareDemo(pool);
  }
  expect((await pool.query("SELECT 1 FROM users")).rowCount).toBe(0);
});

test("sets up once, even when asked twice or after someone signed up with a demo number", async () => {
  vi.stubEnv("DEMO_PASSWORD", " demo-password ");
  await signUp(pool, "Someone", PLAYER, "their-password");
  await Promise.all([prepareDemo(pool), prepareDemo(pool)]);

  const { rows } = await pool.query("SELECT id FROM turfs ORDER BY id");
  expect(rows).toHaveLength(2);
  expect(await listFreeSlots(pool, rows[0].id, addDays(kampalaDate(new Date()), 1))).toHaveLength(28);
  for (const [phone, page] of [[HUB_ADMIN, "/admin"], [TURF_ADMIN, "/admin"], [PLAYER, "/bookings"]]) {
    expect(await getStartPage(pool, await signIn(pool, phone, "demo-password"))).toBe(page);
  }
});

test("follows a changed password", async () => {
  vi.stubEnv("DEMO_PASSWORD", "another-password");
  await prepareDemo(pool);
  await expect(signIn(pool, HUB_ADMIN, "demo-password")).rejects.toThrow("don't match");
  await signIn(pool, HUB_ADMIN, "another-password");
  expect((await pool.query("SELECT 1 FROM turfs")).rowCount).toBe(2);
});

test("has a regular team with stats, added to a demo from before results existed", async () => {
  await pool.query("DELETE FROM payments; DELETE FROM bookings; DELETE FROM teams");
  vi.stubEnv("DEMO_PASSWORD", "another-password");
  await prepareDemo(pool);
  await prepareDemo(pool);
  const [team] = await listTeams(pool, (await pool.query("SELECT id FROM turfs ORDER BY id")).rows[0].id);
  expect(team).toMatchObject({ name: "Nile Rovers", played: 6 });
  expect((await getTeamStats(pool, team.token))!.scorers[0]).toEqual({ player: "Okello", goals: 5 });
  expect((await pool.query("SELECT 1 FROM bookings")).rowCount).toBe(7);
});
