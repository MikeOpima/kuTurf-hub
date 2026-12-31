import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { addWalkIn, cancelBooking, getDay, listFreeSlots } from "@/lib/admin/calendar";
import { addSlots, planSlots } from "@/lib/admin/timetable";
import { createTurf, savePitch } from "@/lib/admin/turfs";
import { findSessionUser, signUp } from "@/lib/auth/accounts";
import { getMatchTotals, getOwed, listRefundsDue, markRefundPaid, recordCash, recordPayout, voidCash } from "@/lib/payments/accounts";
import { startPayment, syncBooking, syncOpenPayments, syncPayment } from "@/lib/payments/core";
import { simulator, type PaymentProvider } from "@/lib/payments/provider";
import { bookSlot, cancelOwnBooking, getOwnMatch } from "@/lib/player/bookings";
import { addDays, kampalaDate } from "@/lib/time";
import { freshDatabase } from "./helpers/database";

// Price 100,001 with a 50% deposit, so the deposit has to round: 50,001.
const PRICE = 100_001;
const DEPOSIT = 50_001;
const date = addDays(kampalaDate(new Date()), 7);
const payer = { phone: "256772000000", network: "MTN_MOMO" } as const;
let pool: Pool;
let provider: PaymentProvider;
let turfId: string;
let otherTurfId: string;
let adminId: string;
let captain: string;
let rival: string;

async function book(userId = captain): Promise<{ id: string; slotId: string }> {
  const slotId = (await listFreeSlots(pool, turfId, date))[0].id;
  const { id } = await bookSlot(pool, turfId, userId, { slotId, date, teams: [{ name: "FC", players: [] }], payOnline: true });
  return { id, slotId };
}
async function pay(bookingId: string, full = false, userId = captain): Promise<string> {
  return (await startPayment(pool, provider, userId, bookingId, { full, ...payer }))!.split("/").pop()!;
}
async function answer(reference: string, status: "SUCCESSFUL" | "FAILED" = "SUCCESSFUL") {
  await pool.query("UPDATE simulated_payments SET status = $2 WHERE reference_id = $1", [reference, status]);
  await syncPayment(pool, provider, reference);
}
const expireHold = (id: string) => pool.query("UPDATE bookings SET hold_expires_at = NOW() - INTERVAL '1 second' WHERE id = $1", [id]);
const finish = (id: string) =>
  pool.query("UPDATE bookings SET starts_at = starts_at - INTERVAL '30 days', ends_at = ends_at - INTERVAL '30 days' WHERE id = $1", [id]);
const own = async (id: string, userId = captain) => (await getOwnMatch(pool, userId, id))!;
const refunds = async (turf: string | null = null) => (await listRefundsDue(pool, turf)).map(({ amountUgx, reason }) => ({ amountUgx, reason }));

beforeAll(async () => {
  pool = await freshDatabase();
  provider = simulator(pool);
  const admin = (phone: string) => ({ fullName: "Admin", phone, temporaryPassword: "temporary-1" });
  await createTurf(pool, "Lugogo", "Kampala", admin("256700000001"));
  await createTurf(pool, "Other", "Entebbe", admin("256700000002"));
  [turfId, otherTurfId] = (await pool.query("SELECT id FROM turfs ORDER BY id")).rows.map((r) => r.id);
  adminId = (await pool.query("SELECT id FROM users ORDER BY id")).rows[0].id;
  const pitch = await savePitch(pool, turfId, null, {
    name: "Main", size: "5_A_SIDE", defaultPriceUgx: PRICE, depositPercent: 50, hasFloodlights: true, isActive: true,
  });
  await addSlots(pool, turfId, pitch, planSlots([0, 1, 2, 3, 4, 5, 6], "08:00", "18:00", 60), PRICE, "STANDARD");
  const account = async (phone: string) => (await findSessionUser(pool, await signUp(pool, `Player ${phone}`, phone, "password-1")))!.id;
  captain = await account("256700000011");
  rival = await account("256700000012");
});
beforeEach(() => pool.query("TRUNCATE bookings, payments, refunds, payouts, simulated_payments CASCADE"));
afterAll(() => pool.end());

test("a deposit confirms the held booking, and the rest can be paid later", async () => {
  const { id } = await book();
  expect((await own(id)).status).toBe("HELD");
  await answer(await pay(id));
  expect(await own(id)).toMatchObject({ status: "CONFIRMED", paidUgx: DEPOSIT, depositUgx: DEPOSIT });
  await answer(await pay(id));
  expect((await own(id)).paidUgx).toBe(PRICE);
  await expect(pay(id)).rejects.toThrow("already paid in full");
});

test("hearing about the same payment many times counts it once", async () => {
  const { id } = await book();
  const reference = await pay(id, true);
  await pool.query("UPDATE simulated_payments SET status = 'SUCCESSFUL'");
  await Promise.all(Array.from({ length: 8 }, () => syncPayment(pool, provider, reference)));
  expect((await own(id)).paidUgx).toBe(PRICE);
  expect(await refunds()).toEqual([]);
});

test("a declined payment leaves the hold open for another try", async () => {
  const { id } = await book();
  await answer(await pay(id), "FAILED");
  expect(await own(id)).toMatchObject({ status: "HELD", lastPayment: "FAILED", paidUgx: 0 });
  await answer(await pay(id));
  expect((await own(id)).status).toBe("CONFIRMED");
});

test("only one payment request can be open at a time", async () => {
  const { id } = await book();
  const results = await Promise.allSettled([pay(id), pay(id), pay(id)]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
});

test("nobody can pay for, or start paying on, someone else's booking", async () => {
  const { id } = await book();
  await expect(pay(id, false, rival)).rejects.toThrow("can't be paid for");
});

test("late money still confirms the booking when the slot is free", async () => {
  const { id } = await book();
  const reference = await pay(id);
  await expireHold(id);
  await pool.query("UPDATE bookings SET status = 'EXPIRED' WHERE id = $1", [id]);
  await answer(reference);
  expect((await own(id)).status).toBe("CONFIRMED");
});

test("late money is owed back when someone else has taken the slot", async () => {
  const first = await book();
  const reference = await pay(first.id);
  await expireHold(first.id);
  const second = await book(rival);
  expect(second.slotId).toBe(first.slotId);
  await answer(await pay(second.id, false, rival));
  await answer(reference);
  expect((await own(second.id, rival)).status).toBe("CONFIRMED");
  expect(await own(first.id)).toMatchObject({ status: "EXPIRED", refundDueUgx: DEPOSIT, paidUgx: 0 });
  expect(await refunds()).toEqual([{ amountUgx: DEPOSIT, reason: "SLOT_TAKEN" }]);
});

test("a wrong amount never confirms a booking", async () => {
  const { id } = await book();
  const reference = await pay(id);
  await pool.query("UPDATE simulated_payments SET amount_ugx = 500");
  await answer(reference);
  expect((await own(id)).status).toBe("HELD");
  expect(await refunds()).toEqual([{ amountUgx: 500, reason: "WRONG_AMOUNT" }]);
});

test("paying twice owes the extra back", async () => {
  const { id } = await book();
  const slow = await pay(id, true);
  await pool.query("UPDATE payments SET created_at = NOW() - INTERVAL '3 minutes'");
  await answer(await pay(id, true));
  await answer(slow);
  expect((await own(id)).paidUgx).toBe(PRICE);
  expect(await refunds()).toEqual([{ amountUgx: PRICE, reason: "OVERPAID" }]);
});

test("a player who cancels loses only the deposit; when the turf cancels, everything goes back", async () => {
  const byPlayer = await book();
  await answer(await pay(byPlayer.id, true));
  await cancelOwnBooking(pool, captain, byPlayer.id);
  expect(await refunds()).toEqual([{ amountUgx: PRICE - DEPOSIT, reason: "CANCELLED" }]);

  await pool.query("TRUNCATE refunds");
  const byTurf = await book();
  await answer(await pay(byTurf.id));
  await recordCash(pool, turfId, adminId, byTurf.id, 1_000);
  await cancelBooking(pool, turfId, adminId, "ADMIN", byTurf.id);
  expect(await refunds()).toEqual([{ amountUgx: DEPOSIT, reason: "CANCELLED" }]);
  expect(await refunds(turfId)).toEqual([{ amountUgx: 1_000, reason: "CANCELLED" }]);
  expect(await refunds(otherTurfId)).toEqual([]);
});

test("cash and Mobile Money arriving together can't both count in full", async () => {
  for (let round = 0; round < 5; round++) {
    const { id } = await book();
    await answer(await pay(id));
    const reference = await pay(id);
    await pool.query("UPDATE simulated_payments SET status = 'SUCCESSFUL'");
    await Promise.allSettled([recordCash(pool, turfId, adminId, id, PRICE - DEPOSIT), syncPayment(pool, provider, reference)]);
    expect((await own(id)).paidUgx).toBe(PRICE);
    await pool.query("TRUNCATE bookings CASCADE");
  }
});

test("money that arrives after a cancellation is owed back", async () => {
  const { id } = await book();
  await answer(await pay(id));
  const balance = await pay(id);
  await cancelOwnBooking(pool, captain, id);
  await answer(balance);
  expect(await refunds()).toEqual([{ amountUgx: PRICE - DEPOSIT, reason: "CANCELLED" }]);
});

test("cash can't exceed what is left, can be undone, and stays inside the turf", async () => {
  const slot = (await listFreeSlots(pool, turfId, date))[0];
  await addWalkIn(pool, turfId, adminId, { slotId: slot.id, date, name: "Walk-in FC", phone: null });
  const { id } = (await getDay(pool, turfId, date)).bookings[0];
  await expect(recordCash(pool, otherTurfId, adminId, id, 1)).rejects.toThrow("no longer active");
  await expect(recordCash(pool, turfId, adminId, id, PRICE + 1)).rejects.toThrow("more than what is left");
  const twice = await Promise.allSettled([1, 2].map(() => recordCash(pool, turfId, adminId, id, PRICE)));
  expect(twice.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(await getMatchTotals(pool, turfId, date, date)).toEqual({ matches: 1, expectedUgx: PRICE, mobileUgx: 0, cashUgx: PRICE, unpaidUgx: 0 });

  const paymentId = (await pool.query("SELECT id FROM payments")).rows[0].id;
  await expect(voidCash(pool, otherTurfId, paymentId)).rejects.toThrow("can't be removed");
  await voidCash(pool, turfId, paymentId);
  expect(await getMatchTotals(pool, turfId, date, date)).toMatchObject({ cashUgx: 0, unpaidUgx: PRICE });
});

test("a turf is owed Mobile Money, not cash, once the match is over, and never paid twice", async () => {
  const { id } = await book();
  await answer(await pay(id));
  await recordCash(pool, turfId, adminId, id, PRICE - DEPOSIT);
  expect(await getOwed(pool, turfId)).toMatchObject({ nowUgx: 0, upcomingUgx: DEPOSIT });
  await expect(recordPayout(pool, adminId, turfId, 1, "TX")).rejects.toThrow("more than this turf is owed");
  await finish(id);
  expect(await getOwed(pool, turfId)).toMatchObject({ nowUgx: DEPOSIT, upcomingUgx: 0 });
  const payouts = await Promise.allSettled([1, 2].map(() => recordPayout(pool, adminId, turfId, DEPOSIT, "TX")));
  expect(payouts.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect((await getOwed(pool, turfId)).nowUgx).toBe(0);
  expect(await getOwed(pool, otherTurfId)).toMatchObject({ nowUgx: 0, upcomingUgx: 0 });
});

test("a kept deposit goes to the turf, and a refund is only marked once", async () => {
  const { id } = await book();
  await answer(await pay(id, true));
  await cancelOwnBooking(pool, captain, id);
  expect((await getOwed(pool, turfId)).nowUgx).toBe(DEPOSIT);
  const [refund] = await listRefundsDue(pool, null);
  expect(refund.phone).toBe(payer.phone);
  await expect(markRefundPaid(pool, turfId, adminId, refund.id, null)).rejects.toThrow("already");
  await markRefundPaid(pool, null, adminId, refund.id, "TX1");
  await expect(markRefundPaid(pool, null, adminId, refund.id, "TX1")).rejects.toThrow("already");
  expect(await own(id)).toMatchObject({ refundDueUgx: 0, refundPaidUgx: PRICE - DEPOSIT });
  expect((await getOwed(pool, turfId)).nowUgx).toBe(DEPOSIT);
});

test("the scheduled check finds payments nobody is watching, and one failure doesn't stop it", async () => {
  const a = await book();
  const b = await book(rival);
  const broken = await pay(a.id);
  await pay(b.id, false, rival);
  await pool.query("UPDATE simulated_payments SET status = 'SUCCESSFUL'");
  const flaky: PaymentProvider = {
    ...provider,
    check: (reference) => (reference === broken ? Promise.reject(new Error("offline")) : provider.check(reference)),
  };
  expect(await syncOpenPayments(pool, flaky)).toEqual({ checked: 2, failed: 1 });
  expect((await own(b.id, rival)).status).toBe("CONFIRMED");
  await syncBooking(pool, provider, a.id);
  expect((await own(a.id)).status).toBe("CONFIRMED");
});
