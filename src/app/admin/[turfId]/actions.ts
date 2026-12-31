"use server";

import type { ActionState } from "@/components/action-form";
import { addWalkIn, blockPitch, cancelBooking, setCheckedIn } from "@/lib/admin/calendar";
import { addSlots, clearDay, planSlots, RATE_TIERS, updateSlot } from "@/lib/admin/timetable";
import { addMember, PITCH_SIZES, removeMember, savePitch, updateTurf } from "@/lib/admin/turfs";
import { markRefundPaid, recordCash, voidCash } from "@/lib/payments/accounts";
import { requireTurf } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { id, matching, oneOf, optionalPhone, optionalText, phone, text, wholeNumber } from "@/lib/form";
import { runAction } from "@/lib/run-action";
import { DAYS, fromKampalaInput, isDate } from "@/lib/time";

const MAX_PRICE = 100_000_000;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// Staff and admins

export async function walkInAction(_: ActionState, form: FormData) {
  const { user, turf } = await requireTurf(form.get("turfId"));
  return runAction(async () => {
    const date = form.get("date");
    if (!isDate(date)) throw new UserError("Choose a date.");
    await addWalkIn(getPool(), turf.id, user.id, {
      slotId: id(form, "slotId"),
      date,
      name: text(form, "name", "the customer's name", 120),
      phone: optionalPhone(form, "phone"),
    });
    return "Booked.";
  });
}

export async function blockAction(_: ActionState, form: FormData) {
  const { user, turf } = await requireTurf(form.get("turfId"));
  return runAction(async () => {
    const startsAt = fromKampalaInput(String(form.get("startsAt")));
    const endsAt = fromKampalaInput(String(form.get("endsAt")));
    if (!startsAt || !endsAt) throw new UserError("Enter when the block starts and ends.");
    const note = optionalText(form, "note", "the reason", 120) ?? "Maintenance";
    await blockPitch(getPool(), turf.id, user.id, { pitchId: id(form, "pitchId"), startsAt, endsAt, note });
    return "Pitch blocked.";
  });
}

export async function cancelAction(_: ActionState, form: FormData) {
  const { user, turf } = await requireTurf(form.get("turfId"));
  return runAction(async () => {
    await cancelBooking(getPool(), turf.id, user.id, turf.role, id(form, "bookingId"));
    return "Cancelled.";
  });
}

export async function checkInAction(_: ActionState, form: FormData) {
  const { turf } = await requireTurf(form.get("turfId"));
  return runAction(async () => {
    const checkedIn = form.get("checkedIn") === "yes";
    await setCheckedIn(getPool(), turf.id, id(form, "bookingId"), checkedIn);
    return checkedIn ? "Checked in." : "Check-in undone.";
  });
}

export async function cashAction(_: ActionState, form: FormData) {
  const { user, turf } = await requireTurf(form.get("turfId"));
  return runAction(async () => {
    await recordCash(getPool(), turf.id, user.id, id(form, "bookingId"), wholeNumber(form, "amount", "the cash received", 1, MAX_PRICE));
    return "Cash recorded.";
  });
}

// Admins only

export async function voidCashAction(_: ActionState, form: FormData) {
  const { turf } = await requireTurf(form.get("turfId"), "ADMIN");
  return runAction(async () => {
    await voidCash(getPool(), turf.id, id(form, "paymentId"));
    return "Removed.";
  });
}

export async function cashRefundPaidAction(_: ActionState, form: FormData) {
  const { user, turf } = await requireTurf(form.get("turfId"), "ADMIN");
  return runAction(async () => {
    await markRefundPaid(getPool(), turf.id, user.id, id(form, "refundId"), null);
    return "Marked as refunded.";
  });
}

export async function savePitchAction(_: ActionState, form: FormData) {
  const { turf } = await requireTurf(form.get("turfId"), "ADMIN");
  return runAction(async () => {
    const pitchId = form.has("pitchId") ? id(form, "pitchId") : null;
    await savePitch(getPool(), turf.id, pitchId, {
      name: text(form, "name", "the pitch's name", 100),
      size: oneOf(form, "size", "a pitch size", PITCH_SIZES),
      defaultPriceUgx: wholeNumber(form, "price", "the usual price", 0, MAX_PRICE),
      depositPercent: wholeNumber(form, "deposit", "the deposit", 0, 100),
      hasFloodlights: form.has("floodlights"),
      isActive: !pitchId || form.has("active"),
    });
    return pitchId ? "Pitch saved." : "Pitch added. Open it to set its time slots.";
  });
}

export async function addSlotsAction(_: ActionState, form: FormData) {
  const { turf } = await requireTurf(form.get("turfId"), "ADMIN");
  return runAction(async () => {
    const days = DAYS.map((_, day) => day).filter((day) => form.getAll("days").includes(String(day)));
    if (!days.length) throw new UserError("Choose at least one day.");
    const planned = planSlots(
      days,
      matching(form, "opens", "a start time", TIME),
      matching(form, "closes", "an end time", TIME),
      wholeNumber(form, "duration", "the slot length", 15, 480),
    );
    if (!planned.length) throw new UserError("Those hours are too short for one slot.");
    const { added, skipped } = await addSlots(
      getPool(),
      turf.id,
      id(form, "pitchId"),
      planned,
      wholeNumber(form, "price", "the price", 0, MAX_PRICE),
      oneOf(form, "tier", "a rate", RATE_TIERS),
    );
    if (!added) throw new UserError("Every one of those times overlaps a slot you already have.");
    return `${added} added.${skipped ? ` ${skipped} skipped because they overlap existing slots.` : ""}`;
  });
}

export async function updateSlotAction(_: ActionState, form: FormData) {
  const { turf } = await requireTurf(form.get("turfId"), "ADMIN");
  return runAction(async () => {
    await updateSlot(getPool(), turf.id, id(form, "slotId"), {
      priceUgx: wholeNumber(form, "price", "the price", 0, MAX_PRICE),
      tier: oneOf(form, "tier", "a rate", RATE_TIERS),
      isAvailable: form.has("available"),
    });
    return "Saved.";
  });
}

export async function clearDayAction(_: ActionState, form: FormData) {
  const { turf } = await requireTurf(form.get("turfId"), "ADMIN");
  return runAction(async () => {
    const removed = await clearDay(getPool(), turf.id, id(form, "pitchId"), wholeNumber(form, "day", "a day", 0, 6));
    return `${removed} removed.`;
  });
}

export async function addMemberAction(_: ActionState, form: FormData) {
  const { turf } = await requireTurf(form.get("turfId"), "ADMIN");
  return runAction(async () => {
    const { existingAccount } = await addMember(getPool(), turf.id, {
      fullName: text(form, "fullName", "their name", 120),
      phone: phone(form, "phone"),
      temporaryPassword: String(form.get("temporaryPassword") ?? ""),
      role: oneOf(form, "role", "a role", ["ADMIN", "STAFF"]),
    });
    return existingAccount
      ? `Added. That phone number already had an account, named ${existingAccount}, and keeps its own password. If that isn't the right person, remove them now.`
      : "Added. Give them their phone number and temporary password to sign in.";
  });
}

export async function removeMemberAction(_: ActionState, form: FormData) {
  const { turf } = await requireTurf(form.get("turfId"), "ADMIN");
  return runAction(async () => {
    await removeMember(getPool(), turf.id, id(form, "userId"));
    return "Removed.";
  });
}

export async function updateTurfAction(_: ActionState, form: FormData) {
  const { turf } = await requireTurf(form.get("turfId"), "ADMIN");
  return runAction(async () => {
    const mapUrl = optionalText(form, "mapUrl", "the map link", 500);
    if (mapUrl && !/^https:\/\/\S+$/.test(mapUrl)) throw new UserError("The map link has to start with https://");
    await updateTurf(getPool(), turf.id, {
      name: text(form, "name", "the turf's name", 120),
      location: text(form, "location", "the location", 150),
      mapUrl,
      contactPhone: optionalPhone(form, "contactPhone"),
      cancellationNoticeHours: wholeNumber(form, "notice", "the notice period", 0, 720),
    });
    return "Settings saved.";
  });
}
