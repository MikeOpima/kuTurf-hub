import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { PitchForm } from "@/components/pitch-form";
import { clock, listSlots, RATE_TIERS, type RateTier } from "@/lib/admin/timetable";
import { getPitch } from "@/lib/admin/turfs";
import { requireTurf } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { isId } from "@/lib/form";
import { TIER_LABELS } from "@/lib/labels";
import { DAYS } from "@/lib/time";
import { addSlotsAction, clearDayAction, updateSlotAction } from "../../actions";

const WEEK_FROM_MONDAY = [1, 2, 3, 4, 5, 6, 0];

export default async function PitchPage({ params }: PageProps<"/admin/[turfId]/pitches/[pitchId]">) {
  const { turfId, pitchId } = await params;
  const { turf } = await requireTurf(turfId, "ADMIN");
  const pitch = isId(pitchId) ? await getPitch(getPool(), turf.id, pitchId) : null;
  if (!pitch) notFound();
  const slots = await listSlots(getPool(), turf.id, pitch.id);
  const ids = (
    <>
      <input type="hidden" name="turfId" value={turf.id} />
      <input type="hidden" name="pitchId" value={pitch.id} />
    </>
  );

  return (
    <main className="flex flex-col gap-5">
      <h1 className="text-lg font-semibold">{pitch.name}</h1>
      <div className="grid items-start gap-5 md:grid-cols-2">
        <section className="card">
          <h2 className="mb-3 text-lg font-semibold">Add time slots</h2>
          <ActionForm action={addSlotsAction} submit="Add slots">
            {ids}
            <fieldset>
              <legend className="mb-1 text-sm font-medium">Days</legend>
              <div className="grid grid-cols-2 gap-x-3">
                {WEEK_FROM_MONDAY.map((day) => (
                  <label key={day} className="flex min-h-11 items-center gap-2">
                    <input type="checkbox" name="days" value={day} className="size-5" /> {DAYS[day]}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid grid-cols-2 gap-3">
              <label className="field">From<input name="opens" type="time" defaultValue="08:00" required /></label>
              <label className="field">Until<input name="closes" type="time" defaultValue="18:00" required /></label>
            </div>
            <p className="text-sm text-muted">Use 00:00 for midnight. Add evening or weekend hours separately to give them their own price.</p>
            <label className="field">Slot length, minutes<input name="duration" type="number" min={15} max={480} defaultValue={60} required /></label>
            <label className="field">Price per slot, UGX<input name="price" inputMode="numeric" defaultValue={pitch.defaultPriceUgx} required /></label>
            <TierField />
          </ActionForm>
        </section>
        <section className="card">
          <h2 className="mb-3 text-lg font-semibold">Pitch details</h2>
          <PitchForm turfId={turf.id} pitch={pitch} />
        </section>
      </div>

      <section className="card">
        <h2 className="text-lg font-semibold">Weekly timetable</h2>
        <p className="text-sm text-muted">Changes apply to new bookings. Bookings already made keep their time and price.</p>
        {WEEK_FROM_MONDAY.map((day) => {
          const today = slots.filter((slot) => slot.day === day);
          if (!today.length) return <p key={day} className="border-t border-line py-2 text-muted">{DAYS[day]}: no slots</p>;
          return (
            <details key={day} className="border-t border-line">
              <summary>
                {DAYS[day]}: {today.length} {today.length === 1 ? "slot" : "slots"}
              </summary>
              <ul className="divide-y divide-line">
                {today.map((slot) => (
                  <li key={slot.id} className="py-3">
                    <ActionForm action={updateSlotAction} submit="Save" tone="quiet" className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[8rem_1fr_1fr_auto_auto]">
                      <input type="hidden" name="turfId" value={turf.id} />
                      <input type="hidden" name="slotId" value={slot.id} />
                      <p className="col-span-2 font-medium tabular-nums sm:col-span-1 sm:self-center">
                        {clock(slot.startMinute)} to {clock(slot.startMinute + slot.duration)}
                      </p>
                      <label className="field">Price, UGX<input name="price" inputMode="numeric" defaultValue={slot.priceUgx} required /></label>
                      <TierField value={slot.tier} />
                      <label className="flex min-h-11 items-center gap-2">
                        <input type="checkbox" name="available" defaultChecked={slot.isAvailable} className="size-5" /> Open
                      </label>
                    </ActionForm>
                  </li>
                ))}
              </ul>
              <details className="text-sm">
                <summary>Remove all {DAYS[day]} slots</summary>
                <ActionForm action={clearDayAction} submit={`Yes, remove ${today.length}`} tone="danger">
                  {ids}
                  <input type="hidden" name="day" value={day} />
                </ActionForm>
              </details>
            </details>
          );
        })}
      </section>
    </main>
  );
}

function TierField({ value = "STANDARD" }: { value?: RateTier }) {
  return (
    <label className="field">
      Rate
      <select name="tier" defaultValue={value}>
        {RATE_TIERS.map((tier) => <option key={tier} value={tier}>{TIER_LABELS[tier]}</option>)}
      </select>
    </label>
  );
}
