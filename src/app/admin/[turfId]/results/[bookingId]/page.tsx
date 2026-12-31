import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { EventRows } from "@/components/event-rows";
import { STAT_LABELS, StatIcon } from "@/components/stat-icons";
import { requireTurf } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { isId } from "@/lib/form";
import { getMatchForResult, getResult, STATS } from "@/lib/stats/results";
import { listTeams } from "@/lib/stats/teams";
import { formatDay, formatTime, kampalaDate } from "@/lib/time";
import { deleteResultAction, saveResultAction } from "./actions";

export default async function ResultPage({ params }: PageProps<"/admin/[turfId]/results/[bookingId]">) {
  const { turfId, bookingId } = await params;
  const { turf } = await requireTurf(turfId);
  const match = isId(bookingId) ? await getMatchForResult(getPool(), turf.id, bookingId) : null;
  if (!match) notFound();
  const [result, teams] = await Promise.all([getResult(getPool(), bookingId), listTeams(getPool(), turf.id)]);
  const date = kampalaDate(match.startsAt);
  const ids = (
    <>
      <input type="hidden" name="turfId" value={turf.id} />
      <input type="hidden" name="bookingId" value={bookingId} />
    </>
  );
  const sides = [
    { side: "HOME", label: "Home team", saved: result?.home, name: result?.home.team ?? match.teams[0]?.name ?? match.bookedFor },
    { side: "AWAY", label: "Away team", saved: result?.away, name: result?.away.team ?? match.teams[1]?.name },
  ] as const;

  return (
    <main className="flex max-w-3xl flex-col gap-5">
      <div>
        <Link href={`/admin/${turf.id}?date=${date}`} className="link">Back to bookings</Link>
        <h1 className="heading mt-3 text-2xl">Match result</h1>
        <p className="mt-1 text-muted">{match.pitchName}, {formatDay(date)}, {formatTime(match.startsAt)} to {formatTime(match.endsAt)}</p>
      </div>
      {!match.hasStarted ? (
        <p className="card">You can enter the result once the match has started.</p>
      ) : (
        <>
          <div className="card">
            <ActionForm action={saveResultAction} submit="Save result" className="flex flex-col gap-6">
              {ids}
              <div>
                <datalist id="teams">{teams.map((team) => <option key={team.token} value={team.name}>{team.played} played here</option>)}</datalist>
                <div className="grid grid-cols-2 gap-3">
                  {sides.map(({ side, label, name }) => (
                    <label key={side} className="field">{label}<input name={`${side}.team`} list="teams" defaultValue={name ?? ""} maxLength={80} required /></label>
                  ))}
                </div>
                <p className="mt-2 text-sm text-muted">Use the same name each time a team plays, so its matches are counted together.</p>
              </div>
              <div className="flex flex-col gap-3">
                {STATS.map((stat) => (
                  <div key={stat} role="group" aria-label={STAT_LABELS[stat]} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                    {sides.map(({ side, label, saved }, i) => (
                      <input
                        key={side} name={`${side}.${stat}`} aria-label={`${STAT_LABELS[stat]}, ${label.toLowerCase()}`} inputMode="numeric" maxLength={2}
                        defaultValue={saved?.[stat] ?? ""} placeholder={stat === "goals" ? "" : "0"} required={stat === "goals"}
                        className={`input text-center tabular-nums ${i ? "order-3" : "order-1"}`}
                      />
                    ))}
                    <span className="label order-2 flex w-24 flex-col items-center gap-1 text-muted"><StatIcon stat={stat} />{STAT_LABELS[stat]}</span>
                  </div>
                ))}
              </div>
              <EventRows key={JSON.stringify(result?.events)} events={result?.events ?? []} players={[...new Set(match.teams.flatMap((team) => team.players))]} />
            </ActionForm>
          </div>
          {result && (
            <details className="card">
              <summary>Remove this result</summary>
              <p className="mb-3">This takes the match out of both teams&apos; stats. The booking stays.</p>
              <ActionForm action={deleteResultAction} submit="Yes, remove it" tone="danger">{ids}</ActionForm>
            </details>
          )}
        </>
      )}
    </main>
  );
}
