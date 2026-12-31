import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { getDay, type CalendarBooking, type FreeSlot } from "@/lib/admin/calendar";
import { listPitches } from "@/lib/admin/turfs";
import { requireTurf } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { SIZE_LABELS, TIER_LABELS } from "@/lib/labels";
import { addDays, formatDay, formatTime, formatUgx, isDate, kampalaDate } from "@/lib/time";
import { blockAction, cancelAction, cashAction, checkInAction, walkInAction } from "./actions";

export default async function BookingsPage({ params, searchParams }: PageProps<"/admin/[turfId]">) {
  const { turf } = await requireTurf((await params).turfId);
  const today = kampalaDate(new Date());
  const asked = (await searchParams).date;
  const date = isDate(asked) ? asked : today;
  const [pitches, day] = await Promise.all([listPitches(getPool(), turf.id), getDay(getPool(), turf.id, date)]);
  const isAdmin = turf.role === "ADMIN";

  return (
    <main className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">
          {date === today && "Today, "}
          {formatDay(date)}
        </h1>
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/${turf.id}?date=${addDays(date, -1)}`} className="button button-quiet">Day before</Link>
          <Link href={`/admin/${turf.id}?date=${addDays(date, 1)}`} className="button button-quiet">Day after</Link>
          <form className="flex gap-2">
            <input key={date} type="date" name="date" aria-label="Go to date" defaultValue={date} className="min-h-11 rounded-md border border-line bg-white px-2" required />
            <button className="button button-quiet">Go</button>
          </form>
        </div>
      </div>

      {pitches.length === 0 && (
        <p>
          No pitches yet.{" "}
          {isAdmin ? <Link href={`/admin/${turf.id}/pitches`} className="link">Add your first pitch</Link> : "Ask your turf's admin to add one."}
        </p>
      )}

      <div className="grid items-start gap-4 md:grid-cols-2">
        {pitches.map((pitch) => {
          const bookings = day.bookings.filter((b) => b.pitchId === pitch.id);
          const active = bookings.filter((b) => b.status !== "CANCELLED");
          const cancelled = bookings.filter((b) => b.status === "CANCELLED");
          const free = day.free.filter((s) => s.pitchId === pitch.id);
          if (!pitch.isActive && !bookings.length) return null;
          const rows = [
            ...active.map((booking) => ({ at: booking.startsAt, booking, slot: null })),
            ...free.map((slot) => ({ at: slot.startsAt, booking: null, slot })),
          ].sort((a, b) => a.at.getTime() - b.at.getTime());
          return (
            <section key={pitch.id} className="card">
              <h2 className="font-semibold">
                {pitch.name} <span className="font-normal text-muted">{SIZE_LABELS[pitch.size]}</span>
              </h2>
              <p className="mb-2 text-sm text-muted">
                {active.filter((b) => b.type !== "MAINTENANCE").length} booked, {free.filter((s) => !s.isOver).length} free
                {!pitch.isActive && ". Closed to new bookings"}
              </p>
              {rows.length === 0 && (
                <p className="py-2">
                  No time slots on this day.{" "}
                  {isAdmin && <Link href={`/admin/${turf.id}/pitches/${pitch.id}`} className="link">Set the timetable</Link>}
                </p>
              )}
              <ul className="divide-y divide-line">
                {rows.map(({ booking, slot }) =>
                  booking ? (
                    <BookingRow key={`b${booking.id}`} booking={booking} turfId={turf.id} isAdmin={isAdmin} date={date} />
                  ) : (
                    <FreeRow key={`s${slot.id}-${date}`} slot={slot} turfId={turf.id} date={date} />
                  ),
                )}
              </ul>
              {cancelled.length > 0 && (
                <details className="mt-2 border-t border-line text-sm">
                  <summary>{cancelled.length} cancelled</summary>
                  <ul>
                    {cancelled.map((b) => (
                      <li key={b.id} className="py-1 text-muted">
                        {times(b, date)} {b.name}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
          );
        })}
      </div>

      {pitches.length > 0 && (
        <details className="card">
          <summary>Block a pitch for maintenance</summary>
          <ActionForm action={blockAction} submit="Block pitch" clearOnSuccess className="mt-2 grid max-w-xl gap-3 sm:grid-cols-2">
            <input type="hidden" name="turfId" value={turf.id} />
            <label className="field">
              Pitch
              <select name="pitchId">{pitches.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            </label>
            <label className="field">Reason, optional<input name="note" maxLength={120} /></label>
            <label className="field">Starts<input key={date} name="startsAt" type="datetime-local" defaultValue={`${date}T08:00`} required /></label>
            <label className="field">Ends<input key={date} name="endsAt" type="datetime-local" defaultValue={`${date}T10:00`} required /></label>
          </ActionForm>
        </details>
      )}
    </main>
  );
}

/** Adds the date to any end that falls outside the day on screen. */
function times({ startsAt, endsAt }: { startsAt: Date; endsAt: Date }, date: string) {
  const show = (at: Date) => (kampalaDate(at) === date ? formatTime(at) : `${formatDay(kampalaDate(at))} ${formatTime(at)}`);
  const lateFinish = endsAt.getTime() - startsAt.getTime() < 24 * 60 * 60 * 1000 && kampalaDate(startsAt) === date;
  return `${show(startsAt)} to ${lateFinish ? formatTime(endsAt) : show(endsAt)}`;
}

function BookingRow({ booking: b, turfId, isAdmin, date }: { booking: CalendarBooking; turfId: string; isAdmin: boolean; date: string }) {
  const blocked = b.type === "MAINTENANCE";
  const label = blocked ? "Blocked" : b.status === "HELD" ? "Waiting for payment" : b.type === "WALK_IN" ? "Walk-in" : "Online";
  const canCancel = b.status === "CONFIRMED" && b.endsAt > new Date() && (isAdmin || b.type !== "ONLINE");
  const ids = (
    <>
      <input type="hidden" name="turfId" value={turfId} />
      <input type="hidden" name="bookingId" value={b.id} />
    </>
  );
  return (
    <li className={`-mx-4 px-4 py-3 ${blocked ? "bg-line" : "bg-turf-tint"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium tabular-nums">{times(b, date)}</p>
          <p>{b.name}</p>
          <p className="text-sm text-muted">
            {label}
            {!blocked && `, ${formatUgx(b.totalUgx)}, ${b.paidUgx >= b.totalUgx ? "paid" : b.paidUgx > 0 ? `${formatUgx(b.totalUgx - b.paidUgx)} left` : "not paid"}`}
            {b.checkedInAt && `, arrived ${formatTime(b.checkedInAt)}`}
          </p>
          <p className="flex gap-4 text-sm">
            {b.phone && <a href={`tel:+${b.phone}`} className="link">+{b.phone}</a>}
            {b.type === "ONLINE" && <Link href={`/m/${b.shareToken}`} className="link">Teams and players</Link>}
            {!blocked && b.status === "CONFIRMED" && b.startsAt <= new Date() && (
              <Link href={`/admin/${turfId}/results/${b.id}`} className="link">{b.score ? `Result ${b.score}` : "Enter result"}</Link>
            )}
          </p>
        </div>
        {!blocked && b.status === "CONFIRMED" && (
          <ActionForm key={b.checkedInAt ? "in" : "out"} action={checkInAction} submit={b.checkedInAt ? "Undo check-in" : "Check in"} tone="quiet">
            {ids}
            <input type="hidden" name="checkedIn" value={b.checkedInAt ? "no" : "yes"} />
          </ActionForm>
        )}
      </div>
      {!blocked && b.status === "CONFIRMED" && b.paidUgx < b.totalUgx && (
        <details className="text-sm">
          <summary>Record cash</summary>
          <ActionForm key={b.paidUgx} action={cashAction} submit="Save cash received">
            {ids}
            <label className="field">Cash received, UGX<input name="amount" inputMode="numeric" defaultValue={b.totalUgx - b.paidUgx} required /></label>
          </ActionForm>
        </details>
      )}
      {canCancel && (
        <details className="text-sm">
          <summary>{blocked ? "Remove block" : "Cancel booking"}</summary>
          <p className="mb-2">{blocked ? "This opens the pitch for bookings again." : `This frees the slot for someone else and can't be undone.${b.paidUgx > 0 ? ` ${formatUgx(b.paidUgx)} will be owed back to the customer.` : ""}`}</p>
          <ActionForm action={cancelAction} submit={blocked ? "Remove block" : "Yes, cancel it"} tone="danger">{ids}</ActionForm>
        </details>
      )}
    </li>
  );
}

function FreeRow({ slot, turfId, date }: { slot: FreeSlot; turfId: string; date: string }) {
  return (
    <li className="py-3">
      <p className="flex flex-wrap justify-between gap-x-3">
        <span className="font-medium tabular-nums">{times(slot, date)}</span>
        <span className="text-sm text-muted">{TIER_LABELS[slot.tier]}, {formatUgx(slot.priceUgx)}</span>
      </p>
      {slot.isOver ? (
        <p className="text-sm text-muted">Not booked</p>
      ) : (
        <details className="text-sm">
          <summary>Add walk-in</summary>
          <ActionForm action={walkInAction} submit="Book this slot">
            <input type="hidden" name="turfId" value={turfId} />
            <input type="hidden" name="slotId" value={slot.id} />
            <input type="hidden" name="date" value={date} />
            <label className="field">Customer or team name<input name="name" maxLength={120} required /></label>
            <label className="field">Phone number, optional<input name="phone" type="tel" placeholder="0772 123456" /></label>
          </ActionForm>
        </details>
      )}
    </li>
  );
}
