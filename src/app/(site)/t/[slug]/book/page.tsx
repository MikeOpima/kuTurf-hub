import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { bookAction } from "@/app/(site)/bookings/actions";
import { requireUser } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { isId } from "@/lib/form";
import { findTurf, getBookableSlot } from "@/lib/player/bookings";
import { formatDay, formatTime, formatUgx, kampalaDate } from "@/lib/time";

export default async function BookPage({ params, searchParams }: PageProps<"/t/[slug]/book">) {
  const { slug } = await params;
  const turf = await findTurf(getPool(), slug);
  const { slot: slotId, date } = await searchParams;
  if (!turf || !isId(slotId) || typeof date !== "string") notFound();
  await requireUser(`/t/${turf.slug}/book?slot=${slotId}&date=${encodeURIComponent(date)}`);

  let slot;
  try {
    slot = await getBookableSlot(getPool(), turf.id, slotId, date);
  } catch (error) {
    if (!(error instanceof UserError)) throw error;
    return (
      <main className="flex flex-col gap-3">
        <h1 className="text-xl font-semibold">{error.message}</h1>
        <p><Link href={`/t/${turf.slug}`} className="link">See free times at {turf.name}</Link></p>
      </main>
    );
  }
  return (
    <main className="card mx-auto flex w-full max-w-md flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold">Book {slot.pitchName}</h1>
        <p>{turf.name}, {turf.location}</p>
        <p className="font-medium">{formatDay(kampalaDate(slot.startsAt))}, {formatTime(slot.startsAt)} to {formatTime(slot.endsAt)}</p>
        <p>{formatUgx(slot.priceUgx)}, paid at the turf</p>
      </div>
      <ActionForm action={bookAction} submit="Book this slot">
        <input type="hidden" name="slug" value={turf.slug} />
        <input type="hidden" name="slotId" value={slotId} />
        <input type="hidden" name="date" value={date} />
        <label className="field">Your team&apos;s name<input name="team" maxLength={80} required /></label>
        <label className="field">Other team&apos;s name, optional<input name="team" maxLength={80} /></label>
      </ActionForm>
      <p className="text-sm text-muted">You can add players and share the match with your team after booking.</p>
    </main>
  );
}
