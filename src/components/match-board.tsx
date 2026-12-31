import type { EventKind, MatchEvent, SideName } from "@/lib/stats/results";
import { STATS, type Stat } from "@/lib/stats/results";
import type { TeamMatch } from "@/lib/stats/teams";
import { formatDay, kampalaDate } from "@/lib/time";
import { Pitch } from "./pitch";
import { STAT_LABELS, StatIcon } from "./stat-icons";

const STAT_OF: Record<EventKind, Stat> = { GOAL: "goals", YELLOW: "yellows", RED: "reds" };
const NAME_OF: Record<EventKind, string> = { GOAL: "Goal", YELLOW: "Yellow card", RED: "Red card" };

/** One match as a scoreboard: teams, score, totals, the goals on a pitch and when things happened. */
export function MatchBoard({ match }: { match: TeamMatch }) {
  const { home, away, events, minutes } = match;
  const timed = events.filter((event) => event.minute !== null);
  return (
    <section aria-label={`${home.team} ${home.goals}, ${away.team} ${away.goals}`} className="overflow-hidden rounded-card bg-linear-to-b from-[#41514f] via-surface to-night">
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-3 px-4 pt-6 sm:gap-8 sm:px-10">
        <div>
          <p className="label text-muted">Home</p>
          <p className="text-lg leading-tight font-semibold break-words sm:text-3xl">{home.team}</p>
        </div>
        <div className="text-center">
          <p className="text-xs text-muted sm:text-sm">{formatDay(kampalaDate(match.startsAt))}</p>
          <p className="flex items-center text-5xl font-bold tabular-nums sm:text-6xl">
            <span className="pr-3 sm:pr-6">{home.goals}</span>
            <span className="border-l border-slate pl-3 sm:pl-6">{away.goals}</span>
          </p>
        </div>
        <div className="text-right">
          <p className="label text-muted">Away</p>
          <p className="text-lg leading-tight font-semibold break-words sm:text-3xl">{away.team}</p>
        </div>
      </div>

      <dl className="mx-4 mt-5 grid grid-cols-3 gap-y-4 border-t border-line pt-4 sm:mx-10 sm:grid-cols-6">
        {STATS.map((stat) => (
          <div key={stat} className="flex flex-col items-center gap-1 border-line not-first:border-l max-sm:nth-4:border-l-0">
            <dt className="label flex flex-col items-center gap-1.5 text-muted"><StatIcon stat={stat} />{STAT_LABELS[stat]}</dt>
            <dd className="font-semibold tabular-nums">{home[stat]} – {away[stat]}</dd>
          </div>
        ))}
      </dl>

      <div className="mx-auto max-w-3xl px-2 pt-4">
        <Pitch home={home.goals} away={away.goals} label={`${home.goals} goals for ${home.team} on the left, ${away.goals} for ${away.team} on the right`} />
        {home.goals + away.goals > 0 && (
          <p className="px-4 text-center text-xs text-muted">The numbers count each team&apos;s goals. They don&apos;t show where on the pitch each was scored.</p>
        )}
      </div>

      {timed.length > 0 && <Timeline events={timed} minutes={minutes} />}
      {events.length > 0 && (
        <div className="grid grid-cols-2 gap-6 px-4 py-6 text-sm sm:px-10">
          <Moments events={events} side="HOME" team={home.team} />
          <Moments events={events} side="AWAY" team={away.team} />
        </div>
      )}
    </section>
  );
}

function Timeline({ events, minutes }: { events: MatchEvent[]; minutes: number }) {
  const step = minutes <= 60 ? 10 : minutes <= 120 ? 15 : 30;
  const ticks = Array.from({ length: Math.floor(minutes / step) + 1 }, (_, i) => i * step);
  // Each team has its own row, and things in the same minute sit side by side.
  const rows = (["HOME", "AWAY"] as const).map((side) => events.filter((event) => event.side === side));
  return (
    <div aria-hidden className="mt-5 bg-night/50 px-8 pt-3 pb-4 sm:px-14">
      <div className="relative h-6 text-xs font-semibold tabular-nums">
        {ticks.map((tick) => <span key={tick} className="absolute -translate-x-1/2" style={{ left: `${(tick / minutes) * 100}%` }}>{tick}&prime;</span>)}
      </div>
      <div className="relative border-y border-line">
        {ticks.map((tick) => <span key={tick} className="absolute inset-y-0 border-l border-line" style={{ left: `${(tick / minutes) * 100}%` }} />)}
        {rows.map((row, r) => (
          <div key={r} className="relative h-9 first:border-b first:border-line/50">
            {row.map((event, i) => {
              const same = row.slice(0, i).filter((other) => other.minute === event.minute).length;
              return (
                <span key={i} className="absolute top-1.5 -translate-x-1/2" style={{ left: `calc(${((event.minute ?? 0) / minutes) * 100}% + ${same * 14}px)` }}>
                  <StatIcon stat={STAT_OF[event.kind]} />
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">Home on the top row, away below.</p>
    </div>
  );
}

function Moments({ events, side, team }: { events: MatchEvent[]; side: SideName; team: string }) {
  const own = events.filter((event) => event.side === side);
  return (
    <div>
      <h3 className="label mb-2 text-muted">{team}</h3>
      {own.length === 0 && <p className="text-muted">Nothing noted</p>}
      <ul className="flex flex-col gap-2">
        {own.map((event, i) => (
          <li key={i} className="flex items-center gap-2">
            <StatIcon stat={STAT_OF[event.kind]} className="size-5 shrink-0" />
            <span className="sr-only">{NAME_OF[event.kind]}</span>
            <span className="min-w-0 break-words">{event.player ?? NAME_OF[event.kind]}</span>
            {event.minute !== null && <span className="text-muted tabular-nums">{event.minute}&prime;</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
