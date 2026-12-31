import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { listOwnMatches, type OwnMatch } from "@/lib/player/bookings";
import { formatDay, formatTime, kampalaDate } from "@/lib/time";

export default async function BookingsPage() {
  const user = await requireUser("/bookings");
  const matches = await listOwnMatches(getPool(), user.id);
  const now = new Date();
  const upcoming = matches.filter((m) => m.endsAt > now && m.status !== "CANCELLED").reverse();
  const past = matches.filter((m) => !upcoming.includes(m));
  return (
    <main className="flex flex-col gap-5">
      <h1 className="text-2xl font-semibold">My bookings</h1>
      {upcoming.length ? <MatchList matches={upcoming} /> : <p>Nothing coming up. <Link href="/" className="link">Book a pitch</Link></p>}
      {past.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold">Past and cancelled</h2>
          <MatchList matches={past} />
        </section>
      )}
      <p className="text-sm"><Link href="/account/password" className="link">Change your password</Link></p>
    </main>
  );
}

function MatchList({ matches }: { matches: OwnMatch[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {matches.map((m) => (
        <li key={m.id}>
          <Link href={`/bookings/${m.id}`} className="card block hover:border-turf">
            <span className="block font-medium">{formatDay(kampalaDate(m.startsAt))}, {formatTime(m.startsAt)} to {formatTime(m.endsAt)}</span>
            <span className="block">{m.teams.map((team) => team.name).join(" v ")}</span>
            <span className="text-sm text-muted">{m.pitchName}, {m.turf.name}{m.status === "CANCELLED" && ". Cancelled"}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
