import { savePitchAction } from "@/app/admin/[turfId]/actions";
import { PITCH_SIZES, type Pitch } from "@/lib/admin/turfs";
import { SIZE_LABELS } from "@/lib/labels";
import { ActionForm } from "./action-form";

export function PitchForm({ turfId, pitch }: { turfId: string; pitch?: Pitch }) {
  return (
    <ActionForm action={savePitchAction} submit={pitch ? "Save pitch" : "Add pitch"} clearOnSuccess={!pitch}>
      <input type="hidden" name="turfId" value={turfId} />
      {pitch && <input type="hidden" name="pitchId" value={pitch.id} />}
      <label className="field">Pitch name<input name="name" defaultValue={pitch?.name} maxLength={100} required /></label>
      <label className="field">
        Size
        <select name="size" defaultValue={pitch?.size}>
          {PITCH_SIZES.map((size) => <option key={size} value={size}>{SIZE_LABELS[size]}</option>)}
        </select>
      </label>
      <label className="field">Usual price per slot, UGX<input name="price" inputMode="numeric" defaultValue={pitch?.defaultPriceUgx} required /></label>
      <label className="field">Deposit to book online, %<input name="deposit" type="number" min={0} max={100} defaultValue={pitch?.depositPercent ?? 50} required /></label>
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" name="floodlights" defaultChecked={pitch?.hasFloodlights ?? true} className="size-5" /> Has floodlights
      </label>
      {pitch && (
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" name="active" defaultChecked={pitch.isActive} className="size-5" /> Open for new bookings
        </label>
      )}
    </ActionForm>
  );
}
