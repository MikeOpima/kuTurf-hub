import type { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { addWalkIn, blockPitch, cancelBooking, getDay, setCheckedIn } from "@/lib/admin/calendar";
import { addSlots, clearDay, listSlots, planSlots, updateSlot } from "@/lib/admin/timetable";
import { addMember, createTurf, getPitch, listMembers, removeMember, resetPassword, savePitch } from "@/lib/admin/turfs";
import { changePassword, findSessionUser, getTurfAccess, signIn, type User } from "@/lib/auth/accounts";
import { reserve } from "@/lib/bookings/reserve";
import { parsePhone } from "@/lib/form";
import { freshDatabase } from "./helpers/database";

const SATURDAY = "2035-01-06";
const PASSWORD = "temporary-1";
const pitchDetails = { size: "5_A_SIDE", defaultPriceUgx: 100_000, depositPercent: 50, hasFloodlights: true, isActive: true } as const;

let pool: Pool;
let turfA: string;
let turfB: string;
let pitchA: string;
let adminA: User;

async function signedIn(phone: string, password = PASSWORD): Promise<User> {
  return (await findSessionUser(pool, await signIn(pool, phone, password)))!;
}

beforeAll(async () => {
  pool = await freshDatabase();
  await createTurf(pool, "Lugogo Arena", "Kampala", { fullName: "Admin A", phone: "256700000001", temporaryPassword: PASSWORD });
  await createTurf(pool, "Lugogo Arena", "Entebbe", { fullName: "Admin B", phone: "256700000002", temporaryPassword: PASSWORD });
  [turfA, turfB] = (await pool.query("SELECT id FROM turfs ORDER BY id")).rows.map((r) => r.id);
  adminA = await signedIn("256700000001");
  pitchA = await savePitch(pool, turfA, null, { name: "Main", ...pitchDetails });
  await addSlots(pool, turfA, pitchA, planSlots([6], "18:00", "00:00", 60), 120_000, "WEEKEND");
});
afterAll(() => pool.end());

test("phone numbers are accepted however people write them", () => {
  for (const phone of ["0772 123456", "+256 772-123456", "256772123456", "772123456"]) {
    expect(parsePhone(phone)).toBe("256772123456");
  }
  expect(() => parsePhone("12345")).toThrow("Ugandan phone number");
});

test("a turf's admin has no access to another turf", async () => {
  expect((await getTurfAccess(pool, adminA, turfA))?.role).toBe("ADMIN");
  expect(await getTurfAccess(pool, adminA, turfB)).toBeNull();
});

test("one turf can't read or change another turf's data", async () => {
  const [slot] = await listSlots(pool, turfA, pitchA);
  await addWalkIn(pool, turfA, adminA.id, { slotId: slot.id, date: SATURDAY, name: "Private FC", phone: null });
  const booking = (await getDay(pool, turfA, SATURDAY)).bookings[0];
  const change = { priceUgx: 1, tier: "OFF_PEAK", isAvailable: false } as const;

  expect(await getPitch(pool, turfB, pitchA)).toBeNull();
  expect(await listSlots(pool, turfB, pitchA)).toEqual([]);
  expect(await getDay(pool, turfB, SATURDAY)).toEqual({ bookings: [], free: [] });
  expect(await clearDay(pool, turfB, pitchA, 6)).toBe(0);
  await expect(savePitch(pool, turfB, pitchA, { name: "Stolen", ...pitchDetails })).rejects.toThrow("no longer exists");
  await expect(addSlots(pool, turfB, pitchA, planSlots([1], "08:00", "09:00", 60), 1, "STANDARD")).rejects.toThrow("no longer exists");
  await expect(updateSlot(pool, turfB, slot.id, change)).rejects.toThrow("no longer exists");
  await expect(addWalkIn(pool, turfB, adminA.id, { slotId: slot.id, date: SATURDAY, name: "x", phone: null })).rejects.toThrow("no longer open");
  await expect(
    blockPitch(pool, turfB, adminA.id, { pitchId: pitchA, startsAt: new Date("2035-01-01T08:00Z"), endsAt: new Date("2035-01-01T09:00Z"), note: "x" }),
  ).rejects.toThrow("no longer exists");
  await expect(cancelBooking(pool, turfB, adminA.id, "ADMIN", booking.id)).rejects.toThrow("can't be cancelled");
  await expect(setCheckedIn(pool, turfB, booking.id, true)).rejects.toThrow("no longer active");

  await cancelBooking(pool, turfA, adminA.id, "ADMIN", booking.id);
});

test("opening hours become slots, including past midnight", () => {
  expect(planSlots([6], "22:00", "00:00", 60)).toEqual([
    { day: 6, startMinute: 1320, duration: 60 },
    { day: 6, startMinute: 1380, duration: 60 },
  ]);
  expect(planSlots([6], "23:30", "01:30", 60)).toEqual([
    { day: 6, startMinute: 1410, duration: 60 },
    { day: 0, startMinute: 30, duration: 60 },
  ]);
  expect(planSlots([1], "08:00", "09:30", 60)).toHaveLength(1);
});

test("overlapping slots are skipped, even across the end of the week", async () => {
  const pitch = await savePitch(pool, turfA, null, { name: "Overlap", ...pitchDetails });
  await addSlots(pool, turfA, pitch, planSlots([6], "23:30", "00:30", 60), 1, "STANDARD");
  const sunday = await addSlots(pool, turfA, pitch, planSlots([0], "00:00", "02:00", 60), 1, "STANDARD");
  expect(sunday).toEqual({ added: 1, skipped: 1 });
});

test("a walk-in takes the slot at its price, and cancelling frees it", async () => {
  const slots = await listSlots(pool, turfA, pitchA);
  const last = slots[slots.length - 1];
  const walkIn = { slotId: last.id, date: SATURDAY, name: "Kampala FC", phone: null };
  await addWalkIn(pool, turfA, adminA.id, walkIn);
  await expect(addWalkIn(pool, turfA, adminA.id, walkIn)).rejects.toThrow("already a booking");

  const day = await getDay(pool, turfA, SATURDAY);
  const booking = day.bookings.find((b) => b.name === "Kampala FC")!;
  expect(booking).toMatchObject({ type: "WALK_IN", totalUgx: 120_000 });
  // 23:00 to midnight in Kampala is 20:00 to 21:00 UTC.
  expect(booking.startsAt.toISOString()).toBe("2035-01-06T20:00:00.000Z");
  expect(booking.endsAt.toISOString()).toBe("2035-01-06T21:00:00.000Z");
  expect(day.free.map((s) => s.id)).not.toContain(last.id);

  await cancelBooking(pool, turfA, adminA.id, "STAFF", booking.id);
  expect((await getDay(pool, turfA, SATURDAY)).free.map((s) => s.id)).toContain(last.id);
});

test("a maintenance block hides the slots it covers and can't cover a booking", async () => {
  const block = { pitchId: pitchA, startsAt: new Date("2035-01-13T15:30Z"), endsAt: new Date("2035-01-13T16:30Z"), note: "New nets" };
  await blockPitch(pool, turfA, adminA.id, block);
  const { free } = await getDay(pool, turfA, "2035-01-13");
  // 18:30 to 19:30 in Kampala covers two of the six evening slots.
  expect(free.filter((slot) => slot.pitchId === pitchA)).toHaveLength(4);
  await expect(blockPitch(pool, turfA, adminA.id, block)).rejects.toThrow("already a booking");
});

test("staff can't cancel a player's online booking, but an admin can", async () => {
  const { id } = await reserve(pool, {
    type: "ONLINE", hold: true, pitchId: pitchA, bookedBy: adminA.id, createdBy: adminA.id, totalUgx: 1, depositUgx: 1,
    startsAt: new Date("2035-02-01T10:00Z"), endsAt: new Date("2035-02-01T11:00Z"),
  });
  await pool.query("UPDATE bookings SET status = 'CONFIRMED' WHERE id = $1", [id]);
  await expect(cancelBooking(pool, turfA, adminA.id, "STAFF", id)).rejects.toThrow("needs an admin");
  await cancelBooking(pool, turfA, adminA.id, "ADMIN", id);
});

test("adding someone who has an account never changes their password", async () => {
  const added = await addMember(pool, turfA, { fullName: "Renamed", phone: "256700000002", temporaryPassword: "attacker-pass", role: "STAFF" });
  expect(added).toEqual({ existingAccount: "Admin B" });
  await expect(signIn(pool, "256700000002", "attacker-pass")).rejects.toThrow("don't match");
  expect((await signedIn("256700000002")).fullName).toBe("Admin B");
});

test("the last admin can't be removed", async () => {
  await expect(removeMember(pool, turfA, adminA.id)).rejects.toThrow("at least one admin");
  expect((await listMembers(pool, turfA)).map((m) => m.userId)).toContain(adminA.id);
});

test("changing or resetting a password signs out old sessions", async () => {
  const phone = "256700000003";
  await addMember(pool, turfA, { fullName: "Staff", phone, temporaryPassword: PASSWORD, role: "STAFF" });
  const old = await signIn(pool, phone, PASSWORD);
  const staff = (await findSessionUser(pool, old))!;
  expect(staff.mustChangePassword).toBe(true);
  const fresh = await changePassword(pool, staff.id, PASSWORD, "my-own-password");
  expect(await findSessionUser(pool, old)).toBeNull();
  expect((await findSessionUser(pool, fresh))?.mustChangePassword).toBe(false);
  await resetPassword(pool, phone, "temporary-2");
  expect(await findSessionUser(pool, fresh)).toBeNull();
});

test("repeated wrong passwords lock the phone number for a while", async () => {
  const phone = "256700000009";
  for (let i = 0; i < 10; i++) await expect(signIn(pool, phone, "wrong")).rejects.toThrow("don't match");
  await expect(signIn(pool, phone, "wrong")).rejects.toThrow("Too many");
});
