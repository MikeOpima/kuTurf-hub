"use server";

import type { ActionState } from "@/components/action-form";
import { requireTurf } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { id, oneOf, wholeNumber } from "@/lib/form";
import { runAction } from "@/lib/run-action";
import { deleteResult, EVENT_KINDS, MAX_STAT, saveResult, SIDES, STATS, type MatchEvent, type Side, type SideName } from "@/lib/stats/results";

// Turf staff and admins enter results. To let the player who booked do it too,
// add an action that checks the booking is theirs and calls saveResult.

const clean = (value: unknown) => String(value ?? "").trim().replace(/\s+/g, " ");

function readSide(form: FormData, side: SideName): Side {
  const team = clean(form.get(`${side}.team`));
  const count = (stat: string) => {
    const field = `${side}.${stat}`;
    // Only the score is required.
    return stat !== "goals" && !clean(form.get(field)) ? 0 : wholeNumber(form, field, `${stat} for ${team || "each team"}`, 0, MAX_STAT);
  };
  return { team, ...(Object.fromEntries(STATS.map((stat) => [stat, count(stat)])) as Omit<Side, "team">) };
}

function readEvents(form: FormData): MatchEvent[] {
  const [kinds, sides, minutes, players] = ["kind", "side", "minute", "player"].map((name) => form.getAll(`event.${name}`));
  return kinds.flatMap((_, i) => {
    const row = new FormData();
    row.set("kind", kinds[i]);
    row.set("side", sides[i] ?? "");
    row.set("minute", minutes[i] ?? "");
    const player = clean(players[i]) || null;
    const minute = clean(minutes[i]) ? wholeNumber(row, "minute", "the minute", 0, 999) : null;
    if (minute === null && !player) return []; // an unused row
    return [{ kind: oneOf(row, "kind", "a goal or card", EVENT_KINDS), side: oneOf(row, "side", "a team", SIDES), minute, player }];
  });
}

export async function saveResultAction(_: ActionState, form: FormData) {
  const { user, turf } = await requireTurf(form.get("turfId"));
  return runAction(async () => {
    const events = readEvents(form);
    if (events.length > 100) throw new UserError("Add at most 100 goals and cards.");
    await saveResult(getPool(), turf.id, user.id, id(form, "bookingId"), { home: readSide(form, "HOME"), away: readSide(form, "AWAY"), events });
    return "Result saved.";
  });
}

export async function deleteResultAction(_: ActionState, form: FormData) {
  const { turf } = await requireTurf(form.get("turfId"));
  return runAction(async () => {
    await deleteResult(getPool(), turf.id, id(form, "bookingId"));
    return "Result removed.";
  });
}
