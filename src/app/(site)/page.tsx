import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getPool } from "@/lib/db";
import { prepareDemo } from "@/lib/demo";
import { listPublicTurfs } from "@/lib/player/bookings";

export default function Home() {
  return (
    <main className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold">Book a football pitch</h1>
        <p className="text-muted">Choose a turf to see its free times and prices.</p>
      </div>
      <Suspense fallback={<p className="text-muted">Loading turfs…</p>}>
        <Turfs />
      </Suspense>
    </main>
  );
}

async function Turfs() {
  await connection();
  let turfs = await listPublicTurfs(getPool());
  if (!turfs.length) {
    await prepareDemo(getPool());
    turfs = await listPublicTurfs(getPool());
  }
  if (!turfs.length) return <p>No turfs are taking bookings yet. Check back soon.</p>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {turfs.map((turf) => (
        <li key={turf.id}>
          <Link href={`/t/${turf.slug}`} className="card block hover:border-turf">
            <span className="block font-medium">{turf.name}</span>
            <span className="text-sm text-muted">{turf.location}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
