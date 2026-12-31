import Link from "next/link";
import { getPool } from "@/lib/db";
import { getResult } from "@/lib/stats/results";
import { listRegularsInMatch } from "@/lib/stats/teams";
import { Arrow } from "./icons";

/** On a match's page: the final score, and a way into the stats of the regular teams in it. */
export async function MatchStats({ bookingId }: { bookingId: string }) {
  const [result, regulars] = await Promise.all([getResult(getPool(), bookingId), listRegularsInMatch(getPool(), bookingId)]);
  if (!result && !regulars.length) return null;
  return (
    <section className="card flex flex-col gap-4">
      {result && (
        <div>
          <h2 className="label text-muted">Final score</h2>
          <p className="heading mt-1 tabular-nums">{result.home.team} {result.home.goals} – {result.away.goals} {result.away.team}</p>
        </div>
      )}
      {regulars.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {regulars.map((team) => (
            <Link key={team.token} href={`/team/${team.token}`} className="button button-quiet h-auto py-2 whitespace-normal">
              {team.name} stats<Arrow className="size-4 shrink-0" />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
