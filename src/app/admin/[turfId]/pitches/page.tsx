import Link from "next/link";
import { PitchForm } from "@/components/pitch-form";
import { listPitches } from "@/lib/admin/turfs";
import { requireTurf } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { SIZE_LABELS } from "@/lib/labels";
import { formatUgx } from "@/lib/time";

export default async function PitchesPage({ params }: PageProps<"/admin/[turfId]/pitches">) {
  const { turf } = await requireTurf((await params).turfId, "ADMIN");
  const pitches = await listPitches(getPool(), turf.id);
  return (
    <main className="grid items-start gap-5 md:grid-cols-2">
      <section>
        <h1 className="mb-3 text-lg font-semibold">Pitches</h1>
        {pitches.length === 0 && <p>Add your first pitch, then set its time slots and prices.</p>}
        <ul className="flex flex-col gap-3">
          {pitches.map((pitch) => (
            <li key={pitch.id}>
              <Link href={`/admin/${turf.id}/pitches/${pitch.id}`} className="card block hover:border-turf">
                <span className="block font-medium">{pitch.name}</span>
                <span className="text-sm text-muted">
                  {SIZE_LABELS[pitch.size]}, usually {formatUgx(pitch.defaultPriceUgx)}
                  {!pitch.isActive && ". Closed to new bookings"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section className="card">
        <h2 className="mb-3 text-lg font-semibold">Add a pitch</h2>
        <PitchForm turfId={turf.id} />
      </section>
    </main>
  );
}
