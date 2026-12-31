import Link from "next/link";
import { notFound } from "next/navigation";
import { listFreeSlots } from "@/lib/admin/calendar";
import { listPitches } from "@/lib/admin/turfs";
import { getPool } from "@/lib/db";
import { SIZE_LABELS, TIER_LABELS } from "@/lib/labels";
import { findTurf, isBookableDate } from "@/lib/player/bookings";
import { addDays, formatDay, formatTime, formatUgx, kampalaDate } from "@/lib/time";

export default async function TurfPage({ params, searchParams }: PageProps<"/t/[slug]">) {
  const { slug } = await params;
  const turf = await findTurf(getPool(), slug);
  if (!turf) notFound();
  const asked = (await searchParams).date;
  const now = new Date();
  const today = kampalaDate(now);
  const date = isBookableDate(asked) ? asked : today;
  const [pitches, slots] = await Promise.all([listPitches(getPool(), turf.id), listFreeSlots(getPool(), turf.id, date)]);
  const open = pitches.filter((pitch) => pitch.isActive);
  const before = addDays(date, -1);
  const after = addDays(date, 1);

  return (
    <main className="flex flex-col gap-6">
      <div>
        <h1 className="title">{turf.name}</h1>
        <p className="mt-2 text-lg text-muted">{turf.location}</p>
        <p className="flex gap-4">
          {turf.mapUrl && <a href={turf.mapUrl} className="link py-1">Directions</a>}
          {turf.contactPhone && <a href={`tel:+${turf.contactPhone}`} className="link py-1">Call +{turf.contactPhone}</a>}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="heading text-2xl">{date === today && "Today, "}{formatDay(date)}</h2>
        <div className="flex flex-wrap gap-2">
          {isBookableDate(before) && <Link href={`/t/${turf.slug}?date=${before}`} className="button button-quiet">Day before</Link>}
          {isBookableDate(after) && <Link href={`/t/${turf.slug}?date=${after}`} className="button button-quiet">Day after</Link>}
        </div>
      </div>
      {open.length === 0 && <p>This turf isn&apos;t taking online bookings yet.</p>}
      {open.map((pitch) => {
        const free = slots.filter((slot) => slot.pitchId === pitch.id && slot.startsAt > now);
        return (
          <section key={pitch.id} className="card">
            <h3 className="mb-4 heading">
              {pitch.name} <span className="font-normal text-muted">{SIZE_LABELS[pitch.size]}{pitch.hasFloodlights && ", floodlights"}</span>
            </h3>
            {free.length === 0 ? (
              <p>No free times left on this day.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {free.map((slot) => (
                  <li key={slot.id}>
                    <Link href={`/t/${turf.slug}/book?slot=${slot.id}&date=${date}`} prefetch={false} className="flex min-h-12 items-center justify-between gap-3 rounded-xl bg-raised px-4 py-2.5 transition-colors hover:bg-turf hover:text-night [&:hover_.text-muted]:text-night">
                      <span className="font-medium tabular-nums">{formatTime(slot.startsAt)} to {formatTime(slot.endsAt)}</span>
                      <span className="text-right text-sm">
                        {formatUgx(slot.priceUgx)}
                        <span className="block text-muted">{TIER_LABELS[slot.tier]}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </main>
  );
}
