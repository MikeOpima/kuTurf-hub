import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Arrow } from "@/components/icons";
import { getPool } from "@/lib/db";
import { prepareDemo } from "@/lib/demo";
import { listPublicTurfs } from "@/lib/player/bookings";
import hero from "./hero.jpg";

const STEPS = [
  ["Pick a time", "Choose a turf and see which slots are free, with the price for each one."],
  ["Book it", "If the turf asks for a deposit, pay it with Mobile Money. Pay the rest at the turf."],
  ["Share the QR code", "Your team scans it to see the time, the place and who is playing."],
];

export default function Home() {
  return (
    <main data-wide>
      {/* Pulled up so the picture runs behind the top bar. */}
      <section className="relative isolate -mt-19 flex min-h-[min(100svh,56rem)] items-end overflow-hidden bg-slate sm:-mt-20">
        <Image src={hero} alt="" fill priority placeholder="blur" sizes="100vw" className="-z-10 object-cover object-[72%_100%] sm:object-bottom" />
        <div className="absolute inset-0 -z-10 bg-linear-to-t from-night/60 via-night/15 to-transparent" />
        <div className="mx-auto w-full max-w-7xl px-5 pt-32 pb-10 sm:px-8 sm:pb-16">
          <h1 className="display">
            Book the pitch, <br />
            bring the team, <br />
            play the game.
          </h1>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/#turfs" className="button button-light min-h-13 sm:px-7">Find a pitch<Arrow /></Link>
            <Link href="/bookings" className="button button-quiet min-h-13 sm:px-7">My bookings<Arrow /></Link>
          </div>
        </div>
      </section>

      <div className="mx-auto flex max-w-7xl flex-col gap-20 px-4 py-16 sm:gap-28 sm:px-8 sm:py-24">
        <section id="turfs" className="scroll-mt-28">
          <h2 className="title">Choose your turf</h2>
          <p className="mt-3 mb-8 text-lg text-muted">Open one to see its free times and prices.</p>
          <Suspense fallback={<p className="text-muted">Loading turfs…</p>}>
            <Turfs />
          </Suspense>
        </section>

        <section id="how-it-works" className="scroll-mt-28">
          <h2 className="title mb-8">How it works</h2>
          <ol className="grid gap-x-10 gap-y-8 md:grid-cols-3">
            {STEPS.map(([name, text], i) => (
              <li key={name} className="border-t border-slate pt-5">
                <p className="heading text-2xl"><span className="mr-3 text-turf tabular-nums">{i + 1}</span>{name}</p>
                <p className="mt-2 max-w-sm text-muted">{text}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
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
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {turfs.map((turf) => (
        <li key={turf.id}>
          <Link href={`/t/${turf.slug}`} className="card group relative flex h-full min-h-56 flex-col justify-end overflow-hidden">
            <PitchLines />
            <span className="heading relative text-2xl">{turf.name}</span>
            <span className="relative mt-1 flex items-end justify-between gap-4 text-muted">
              {turf.location}
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-turf text-night transition-transform group-hover:translate-x-1 motion-reduce:transition-none"><Arrow /></span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Half a pitch, seen from above, running off the card's corner. */
function PitchLines() {
  return (
    <svg viewBox="0 0 200 120" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden className="absolute -top-16 -right-12 w-72 -rotate-12 text-line transition-colors group-hover:text-slate">
      <path d="M10 5h180v110H10zM100 5v110M190 30h-32v60h32M190 45h-14v30h14M10 30h32v60H10M10 45h14v30H10" />
      <circle cx="100" cy="60" r="20" />
      <path d="M158 48a14 14 0 0 0 0 24M42 48a14 14 0 0 1 0 24" />
    </svg>
  );
}
