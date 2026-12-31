"use client";

import { useState } from "react";
import type { EventKind, MatchEvent } from "@/lib/stats/results";

const KINDS: [EventKind, string][] = [["GOAL", "Goal"], ["YELLOW", "Yellow card"], ["RED", "Red card"]];

/** Rows for who scored or was booked, and when. Rows left empty are ignored. */
export function EventRows({ events, players }: { events: MatchEvent[]; players: string[] }) {
  const [rows, setRows] = useState<{ key: number; event?: MatchEvent }[]>(() => events.map((event, key) => ({ key, event })));
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="heading">Goals and cards, optional</legend>
      <p className="mt-1 text-sm text-muted">Add the minute, the player or both. These also count towards top scorers.</p>
      <datalist id="players">{players.map((player) => <option key={player} value={player} />)}</datalist>
      {rows.map(({ key, event }, i) => (
        <div key={key} role="group" aria-label={`Goal or card ${i + 1}`} className="grid grid-cols-2 items-end gap-2 border-t border-line pt-3 sm:grid-cols-[1fr_1fr_5rem_1.5fr_auto]">
          <label className="field">What<select name="event.kind" defaultValue={event?.kind}>{KINDS.map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}</select></label>
          <label className="field">Team<select name="event.side" defaultValue={event?.side}><option value="HOME">Home</option><option value="AWAY">Away</option></select></label>
          <label className="field">Minute<input name="event.minute" inputMode="numeric" defaultValue={event?.minute ?? ""} /></label>
          <label className="field">Player<input name="event.player" list="players" maxLength={80} defaultValue={event?.player ?? ""} /></label>
          <button type="button" onClick={() => setRows(rows.filter((row) => row.key !== key))} className="button button-quiet max-sm:col-span-2">Remove</button>
        </div>
      ))}
      <button type="button" onClick={() => setRows([...rows, { key: (rows.at(-1)?.key ?? -1) + 1 }])} className="button button-light self-start">Add a goal or card</button>
    </fieldset>
  );
}
