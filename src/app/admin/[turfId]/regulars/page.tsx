import Link from "next/link";
import { requireTurf } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { listTeams, REGULAR_AFTER } from "@/lib/stats/teams";

export default async function RegularsPage({ params }: PageProps<"/admin/[turfId]/regulars">) {
  const { turf } = await requireTurf((await params).turfId);
  const teams = await listTeams(getPool(), turf.id);
  return (
    <main className="flex flex-col gap-5">
      <div>
        <h1 className="heading text-2xl">Regular teams</h1>
        <p className="mt-1 text-muted">A team gets a stats page after {REGULAR_AFTER} matches with results. Enter results from the Bookings page.</p>
      </div>
      {teams.length === 0 ? (
        <p>No results entered yet.</p>
      ) : (
        <ul className="card divide-y divide-line">
          {teams.map((team) => (
            <li key={team.token} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
              <span>
                <span className="block font-medium break-words">{team.name}</span>
                <span className="text-sm text-muted">{team.played} {team.played === 1 ? "match" : "matches"}</span>
              </span>
              {team.played >= REGULAR_AFTER ? (
                <Link href={`/team/${team.token}`} className="link py-2">See stats</Link>
              ) : (
                <span className="text-sm text-muted">{REGULAR_AFTER - team.played} more to go</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
