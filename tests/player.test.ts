import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { listFreeSlots } from "@/lib/admin/calendar";
import { addSlots, planSlots } from "@/lib/admin/timetable";
import { createTurf, savePitch } from "@/lib/admin/turfs";
import { findSessionUser, getStartPage, signIn, signUp } from "@/lib/auth/accounts";
import { safePath } from "@/lib/form";
import { bookSlot, cancelOwnBooking, getOwnMatch, getSharedMatch, replaceShareLink, saveTeams } from "@/lib/player/bookings";
import { addDays, kampalaDate } from "@/lib/time";
import { freshDatabase } from "./helpers/database";

const date = addDays(kampalaDate(new Date()), 7);
const teams = [{ name: "Kampala FC", players: ["Okello", "Musa"] }, { name: "Entebbe FC", players: [] }];
let pool: Pool;
let turfId: string;
let captain: string;
let rival: string;

const slotIds = async (day = date) => (await listFreeSlots(pool, turfId, day)).map((slot) => slot.id);
const book = async (userId = captain, index = 0) =>
  (await bookSlot(pool, turfId, userId, { slotId: (await slotIds())[index], date, teams, payOnline: false })).id;

beforeAll(async () => {
  pool = await freshDatabase();
  await createTurf(pool, "Lugogo", "Kampala", { fullName: "Admin", phone: "256700000001", temporaryPassword: "temporary-1" });
  turfId = (await pool.query("SELECT id FROM turfs")).rows[0].id;
  const pitch = await savePitch(pool, turfId, null, {
    name: "Main", size: "5_A_SIDE", defaultPriceUgx: 100_000, depositPercent: 50, hasFloodlights: true, isActive: true,
  });
  await addSlots(pool, turfId, pitch, planSlots([0, 1, 2, 3, 4, 5, 6], "08:00", "18:00", 60), 100_000, "STANDARD");
  const account = async (phone: string) => (await findSessionUser(pool, await signUp(pool, `Player ${phone}`, phone, "password-1")))!.id;
  captain = await account("256700000011");
  rival = await account("256700000012");
});
beforeEach(() => pool.query("DELETE FROM bookings"));
afterAll(() => pool.end());

test("a phone number can only sign up once, and players and admins start in different places", async () => {
  await expect(signUp(pool, "Someone else", "256700000011", "password-2")).rejects.toThrow("already has an account");
  expect(await getStartPage(pool, await signIn(pool, "256700000011", "password-1"))).toBe("/bookings");
  expect(await getStartPage(pool, await signIn(pool, "256700000001", "temporary-1"))).toBe("/admin");
});

test("two players after the same slot: one gets it", async () => {
  // Pick the slot once: looking it up per player could give the second one the next free slot.
  const [slotId] = await slotIds();
  const results = await Promise.allSettled(
    [captain, rival].map((userId) => bookSlot(pool, turfId, userId, { slotId, date, teams, payOnline: false })),
  );
  expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
});

test("booking confirms the slot at its price and removes it from the calendar", async () => {
  const [first] = await slotIds();
  const match = (await getOwnMatch(pool, captain, await book()))!;
  expect(match).toMatchObject({ status: "CONFIRMED", totalUgx: 100_000, teams });
  expect(await slotIds()).not.toContain(first);
});

test("slots in the past, too far ahead or on the wrong day are refused", async () => {
  const [slotId] = await slotIds();
  const attempt = (day: string) => bookSlot(pool, turfId, captain, { slotId, date: day, teams, payOnline: false });
  await expect(attempt(addDays(date, -14))).rejects.toThrow("next 30 days");
  await expect(attempt(addDays(date, 28))).rejects.toThrow("next 30 days");
  await expect(attempt(addDays(date, 1))).rejects.toThrow("no longer open");
});

test("a player can't hold more than three upcoming bookings, even all at once", async () => {
  const ids = await slotIds();
  const results = await Promise.allSettled(ids.slice(0, 6).map((slotId) => bookSlot(pool, turfId, captain, { slotId, date, teams, payOnline: false })));
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
});

test("only the person who booked can see, change, cancel or re-share a booking", async () => {
  const id = await book();
  const { shareToken } = (await getOwnMatch(pool, captain, id))!;
  expect(await getOwnMatch(pool, rival, id)).toBeNull();
  await expect(saveTeams(pool, rival, id, [{ name: "Hijack", players: [] }])).rejects.toThrow("can't be changed");
  await expect(cancelOwnBooking(pool, rival, id)).rejects.toThrow("too late");
  await replaceShareLink(pool, rival, id);
  expect(await getOwnMatch(pool, captain, id)).toMatchObject({ status: "CONFIRMED", shareToken, teams });
});

test("the shared page shows the teams but not the price, and a new link ends the old one", async () => {
  const id = await book();
  const { shareToken } = (await getOwnMatch(pool, captain, id))!;
  const shared = (await getSharedMatch(pool, shareToken))!;
  expect(shared.teams).toEqual(teams);
  expect(shared).not.toHaveProperty("totalUgx");
  expect(shared).not.toHaveProperty("shareToken");
  await replaceShareLink(pool, captain, id);
  expect(await getSharedMatch(pool, shareToken)).toBeNull();
  expect(await getSharedMatch(pool, "not-a-token")).toBeNull();
});

test("saving teams replaces the line-up and rejects confusing input", async () => {
  const id = await book();
  await saveTeams(pool, captain, id, [{ name: "", players: [] }, { name: "Only FC", players: ["Zed", "Ann"] }]);
  expect((await getOwnMatch(pool, captain, id))!.teams).toEqual([{ name: "Only FC", players: ["Zed", "Ann"] }]);
  await expect(saveTeams(pool, captain, id, [{ name: "", players: ["Ann"] }])).rejects.toThrow("a name");
  await expect(saveTeams(pool, captain, id, [{ name: "A", players: [] }, { name: "A", players: [] }])).rejects.toThrow("different name");
});

test("a player can cancel only before the turf's notice period", async () => {
  const id = await book();
  await pool.query("UPDATE turfs SET cancellation_notice_hours = 720");
  await expect(cancelOwnBooking(pool, captain, id)).rejects.toThrow("too late");
  await pool.query("UPDATE turfs SET cancellation_notice_hours = 24");
  await cancelOwnBooking(pool, captain, id);
  expect((await getOwnMatch(pool, captain, id))!.status).toBe("CANCELLED");
});

test("signing in only ever returns to a page on this site", () => {
  expect(safePath("/t/lugogo/book?slot=1&date=2035-01-01")).toBe("/t/lugogo/book?slot=1&date=2035-01-01");
  for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", "/a\\b", undefined]) {
    expect(safePath(bad)).toBeNull();
  }
});
