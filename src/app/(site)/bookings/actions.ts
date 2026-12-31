"use server";

import { redirect } from "next/navigation";
import type { ActionState } from "@/components/action-form";
import { requireUser } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { id } from "@/lib/form";
import { bookSlot, cancelOwnBooking, findTurf, replaceShareLink, saveTeams } from "@/lib/player/bookings";
import { runAction } from "@/lib/run-action";

const clean = (value: FormDataEntryValue | string) => String(value).trim().replace(/\s+/g, " ");

export async function bookAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  let bookingId: string;
  try {
    const turf = await findTurf(getPool(), String(form.get("slug")));
    if (!turf) throw new UserError("This turf isn't taking bookings any more.");
    bookingId = await bookSlot(getPool(), turf.id, user.id, {
      slotId: id(form, "slotId"),
      date: String(form.get("date")),
      teams: form.getAll("team").map((name) => ({ name: clean(name), players: [] })),
    });
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
  redirect(`/bookings/${bookingId}`);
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
