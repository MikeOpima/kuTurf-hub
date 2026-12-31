import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { requireUser } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { listOwnMatches, type OwnMatch } from "@/lib/player/bookings";
import { signOutAction } from "@/app/sign-in/actions";
import { formatDay, formatTime, kampalaDate } from "@/lib/time";

export default async function BookingsPage() {
  const user = await requireUser("/bookings");
  const matches = await listOwnMatches(getPool(), user.id);
  const now = new Date();
  const upcoming = matches.filter((m) => m.endsAt > now && m.status !== "CANCELLED").reverse();
  const past = matches.filter((m) => !upcoming.includes(m));
  return (
    <main className="flex flex-col gap-6">
      <h1 className="title">My bookings</h1>
      {upcoming.length ? <MatchList matches={upcoming} /> : <p>Nothing coming up. <Link href="/" className="link">Book a pitch</Link></p>}
      {past.length > 0 && (
        <section>
          <h2 className="mb-3 heading">Past and cancelled</h2>
          <MatchList matches={past} />
        </section>
      )}
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <ActionForm action={signOutAction} submit="Sign out" tone="quiet" />
        <Link href="/account/password" className="link">Change your password</Link>
      </div>
    </main>
  );
}

function MatchList({ matches }: { matches: OwnMatch[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {matches.map((m) => (
        <li key={m.id}>
          <Link href={`/bookings/${m.id}`} className="card block">
            <span className="heading block">{formatDay(kampalaDate(m.startsAt))}, {formatTime(m.startsAt)} to {formatTime(m.endsAt)}</span>
            <span className="mt-1.5 block">{m.teams.map((team) => team.name).join(" v ")}</span>
            <span className="text-sm text-muted">{m.pitchName}, {m.turf.name}{m.status === "CANCELLED" && ". Cancelled"}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
