import { ActionForm } from "@/components/action-form";
import { getTurfDetails } from "@/lib/admin/turfs";
import { requireTurf } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { updateTurfAction } from "../actions";

export default async function SettingsPage({ params }: PageProps<"/admin/[turfId]/settings">) {
  const { turf } = await requireTurf((await params).turfId, "ADMIN");
  const details = await getTurfDetails(getPool(), turf.id);
  return (
    <main className="card max-w-xl">
      <h1 className="mb-3 text-lg font-semibold">Turf settings</h1>
      <ActionForm action={updateTurfAction} submit="Save settings">
        <input type="hidden" name="turfId" value={turf.id} />
        <label className="field">Turf name<input name="name" defaultValue={details.name} maxLength={120} required /></label>
        <label className="field">Location<input name="location" defaultValue={details.location} maxLength={150} required /></label>
        <label className="field">Google Maps link, optional<input name="mapUrl" type="url" defaultValue={details.mapUrl ?? ""} /></label>
        <label className="field">Phone number for players, optional<input name="contactPhone" type="tel" defaultValue={details.contactPhone ? `+${details.contactPhone}` : ""} /></label>
        <label className="field">Hours of notice a player must give to cancel<input name="notice" type="number" min={0} max={720} defaultValue={details.cancellationNoticeHours} required /></label>
      </ActionForm>
    </main>
  );
}
