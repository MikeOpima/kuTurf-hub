"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/action-form";
import { requireUser } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { id, isId, oneOf, phone } from "@/lib/form";
import { startPayment, syncBooking } from "@/lib/payments/core";
import { getProvider, NETWORKS } from "@/lib/payments/provider";
import { bookSlot, cancelOwnBooking, findTurf, getOwnMatch, replaceShareLink, saveTeams } from "@/lib/player/bookings";
import { runAction } from "@/lib/run-action";

const clean = (value: FormDataEntryValue | string) => String(value).trim().replace(/\s+/g, " ");

const paymentChoice = (form: FormData) => ({
  full: form.get("amount") === "full",
  phone: phone(form, "payer"),
  network: oneOf(form, "network", "MTN or Airtel", NETWORKS),
});

export async function bookAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  let goTo: string;
  try {
    const provider = getProvider(getPool());
    const payment = provider && paymentChoice(form);
    const turf = await findTurf(getPool(), String(form.get("slug")));
    if (!turf) throw new UserError("This turf isn't taking bookings any more.");
    const booking = await bookSlot(getPool(), turf.id, user.id, {
      slotId: id(form, "slotId"),
      date: String(form.get("date")),
      teams: form.getAll("team").map((name) => ({ name: clean(name), players: [] })),
      payOnline: Boolean(provider),
    });
    goTo = `/bookings/${booking.id}`;
    if (provider && payment && booking.held) {
      try {
        goTo = (await startPayment(getPool(), provider, user.id, booking.id, payment)) ?? goTo;
      } catch (error) {
        // The slot is held, so the booking page is the place to try again.
        if (!(error instanceof UserError)) throw error;
      }
    }
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
  redirect(goTo);
}

export async function payAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  let goTo: string;
  try {
    const provider = getProvider(getPool());
    if (!provider) throw new UserError("Online payment is off. Please pay at the turf.");
    const bookingId = id(form, "bookingId");
    goTo = (await startPayment(getPool(), provider, user.id, bookingId, paymentChoice(form))) ?? `/bookings/${bookingId}`;
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
  redirect(goTo);
}

/** The booking page calls this every few seconds while a payment is open. */
export async function checkPaymentAction(bookingId: string): Promise<void> {
  const user = await requireUser();
  const provider = getProvider(getPool());
  if (!provider || !isId(bookingId) || !(await getOwnMatch(getPool(), user.id, bookingId))) return;
  await syncBooking(getPool(), provider, bookingId);
  refresh();
}

export async function saveTeamsAction(_: ActionState, form: FormData) {
  const user = await requireUser();
  return runAction(async () => {
    const players = form.getAll("players");
    const teams = form.getAll("team").map((name, i) => ({
      name: clean(name),
      players: String(players[i] ?? "").split("\n").map(clean).filter(Boolean),
    }));
    await saveTeams(getPool(), user.id, id(form, "bookingId"), teams);
    return "Teams saved. Everyone with the link sees the change.";
  });
}

export async function cancelOwnAction(_: ActionState, form: FormData) {
  const user = await requireUser();
  return runAction(async () => {
    await cancelOwnBooking(getPool(), user.id, id(form, "bookingId"));
    return "Booking cancelled.";
  });
}

export async function replaceLinkAction(_: ActionState, form: FormData) {
  const user = await requireUser();
  return runAction(async () => {
    await replaceShareLink(getPool(), user.id, id(form, "bookingId"));
    return "Done. Share the new link or QR code with your team.";
  });
}
