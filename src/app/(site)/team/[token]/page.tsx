import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Arrow } from "@/components/icons";
import { MatchBoard } from "@/components/match-board";
import { STAT_LABELS, StatIcon } from "@/components/stat-icons";
import { getPool } from "@/lib/db";
import { STATS } from "@/lib/stats/results";
import { getTeamStats, type TeamMatch } from "@/lib/stats/teams";
import { formatDay, kampalaDate } from "@/lib/time";

// The link is private, like a match's: the page can name players.
export const metadata: Metadata = { title: "Team stats | KuTurf Hub", robots: { index: false }, referrer: "no-referrer" };

const OUTCOMES = {
  W: { label: "Won", style: "bg-turf text-night" },
  D: { label: "Drew", style: "bg-slate text-night" },
  L: { label: "Lost", style: "bg-danger-strong text-white" },
};

function outcome({ side, home, away }: TeamMatch): keyof typeof OUTCOMES {
  const lead = side === "HOME" ? home.goals - away.goals : away.goals - home.goals;
  return lead > 0 ? "W" : lead < 0 ? "L" : "D";
}

export default async function TeamPage({ params, searchParams }: PageProps<"/team/[token]">) {
  const { token } = await params;
  const team = await getTeamStats(getPool(), token);
  if (!team) notFound();
  const asked = (await searchParams).match;
  const shown = team.matches.find((match) => match.id === asked) ?? team.matches[0];

  return (
    <main className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label text-muted">Regulars at <Link href={`/t/${team.turfSlug}`} className="hover:text-turf">{team.turfName}</Link></p>
          <h1 className="title mt-1 break-words">{team.name}</h1>
        </div>
        <div>
          <h2 className="label mb-1.5 text-muted">Last {Math.min(5, team.matches.length)}, newest first</h2>
          <ul className="flex gap-1.5">
            {team.matches.slice(0, 5).map((match) => {
              const { label, style } = OUTCOMES[outcome(match)];
              return <li key={match.id} className={`grid size-8 place-items-center rounded-full text-sm font-bold ${style}`}><span aria-hidden>{outcome(match)}</span><span className="sr-only">{label}</span></li>;
            })}
          </ul>
        </div>
      </div>

      <dl className="card grid grid-cols-4 gap-2 text-center">
        {([["Played", team.played], ["Won", team.won], ["Drawn", team.drawn], ["Lost", team.lost]] as const).map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="label text-muted">{label}</dt>
            <dd className="text-4xl font-medium tracking-[-0.04em] tabular-nums sm:text-5xl">{value}</dd>
          </div>
        ))}
      </dl>

      <MatchBoard match={shown} />

      <div className="grid items-start gap-5 md:grid-cols-2">
        <section className="card">
          <h2 className="heading mb-3">All {team.played} matches</h2>
          <table className="w-full">
            <thead>
              <tr className="label text-muted">
                <th className="pb-2 text-left font-semibold"><span className="sr-only">Stat</span></th>
                <th className="pb-2 text-right font-semibold">Team</th>
                <th className="pb-2 text-right font-semibold">Opponents</th>
              </tr>
            </thead>
            <tbody>
              {STATS.map((stat) => (
                <tr key={stat} className="border-t border-line">
                  <th scope="row" className="py-2.5 text-left font-normal"><span className="flex items-center gap-2.5"><StatIcon stat={stat} className="size-5 text-muted" />{STAT_LABELS[stat]}</span></th>
                  <td className="text-right font-semibold tabular-nums">{team.own[stat]}</td>
                  <td className="text-right text-muted tabular-nums">{team.against[stat]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="card">
          <h2 className="heading mb-3">Top scorers</h2>
          {team.scorers.length === 0 ? (
            <p className="text-muted">No scorers named yet.</p>
          ) : (
            <ol>
              {team.scorers.map((scorer) => (
                <li key={scorer.player} className="flex justify-between gap-4 border-t border-line py-2.5 first:border-t-0">
                  <span className="min-w-0 break-words">{scorer.player}</span>
                  <span className="font-semibold tabular-nums">{scorer.goals}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <section>
        <h2 className="heading mb-3">Recent matches</h2>
        <ul className="flex flex-col gap-2">
          {team.matches.map((match) => (
            <li key={match.id}>
              <Link href={`/team/${token}?match=${match.id}`} aria-current={match === shown ? "true" : undefined} className="card flex items-center gap-4 py-3.5 aria-[current]:bg-raised">
                <span className={`grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold ${OUTCOMES[outcome(match)].style}`}><span aria-hidden>{outcome(match)}</span><span className="sr-only">{OUTCOMES[outcome(match)].label}</span></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium break-words tabular-nums">{match.home.team} {match.home.goals} – {match.away.goals} {match.away.team}</span>
                  <span className="text-sm text-muted">{formatDay(kampalaDate(match.startsAt))}</span>
                </span>
                {match === shown ? <span className="label text-muted">Shown above</span> : <Arrow className="size-4 shrink-0 text-turf" />}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
