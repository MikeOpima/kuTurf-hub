import type { Match } from "@/lib/player/bookings";
import { formatDay, formatTime, kampalaDate } from "@/lib/time";

/** The match as both the person who booked it and their teammates see it. */
export function MatchDetails({ match }: { match: Match }) {
  const { turf } = match;
  return (
    <section className="card flex flex-col gap-4">
      {match.status === "CANCELLED" && <p className="font-semibold text-danger">This match has been cancelled.</p>}
      {match.status === "HELD" && <p className="font-semibold">Waiting for payment.</p>}
      {match.status === "EXPIRED" && <p className="font-semibold text-danger">This booking wasn&apos;t confirmed, because no payment arrived in time.</p>}
      <div>
        <h1 className="text-xl font-semibold">{formatDay(kampalaDate(match.startsAt))}</h1>
        <p className="text-xl font-semibold tabular-nums">{formatTime(match.startsAt)} to {formatTime(match.endsAt)}</p>
        <p className="mt-1">{match.pitchName} at {turf.name}, {turf.location}</p>
        <p className="text-sm text-muted">Booked by {match.bookedBy}</p>
        <p className="flex gap-4">
          {turf.mapUrl && <a href={turf.mapUrl} className="link py-1">Directions</a>}
          {turf.contactPhone && <a href={`tel:+${turf.contactPhone}`} className="link py-1">Call the turf</a>}
        </p>
      </div>
      <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
        {match.teams.map((team) => (
          <div key={team.name}>
            <h2 className="font-semibold">{team.name}</h2>
            {team.players.length ? (
              <ol className="list-decimal pl-6">{team.players.map((player, i) => <li key={i}>{player}</li>)}</ol>
            ) : (
              <p className="text-sm text-muted">No players added yet</p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
