import { METHOD_LABELS } from "@/lib/labels";
import { NETWORKS } from "@/lib/payments/provider";
import { formatUgx } from "@/lib/time";

type Props = { phone: string; totalUgx: number; depositUgx: number; hidden?: boolean };

/** Offers the deposit only when it is less than the total. Hidden when nothing is due now. */
export function PayFields({ phone, totalUgx, depositUgx, hidden }: Props) {
  if (hidden) {
    return (
      <>
        <input type="hidden" name="payer" value={phone} />
        <input type="hidden" name="network" value="MTN_MOMO" />
      </>
    );
  }
  return (
    <>
      {depositUgx < totalUgx ? (
        <fieldset>
          <legend className="text-sm font-medium">Pay now</legend>
          <label className="flex min-h-11 items-center gap-2">
            <input type="radio" name="amount" value="deposit" defaultChecked className="size-5" /> Deposit, {formatUgx(depositUgx)}
          </label>
          <label className="flex min-h-11 items-center gap-2">
            <input type="radio" name="amount" value="full" className="size-5" /> Full price, {formatUgx(totalUgx)}
          </label>
        </fieldset>
      ) : (
        <input type="hidden" name="amount" value="full" />
      )}
      <label className="field">
        Pay with
        <select name="network">{NETWORKS.map((n) => <option key={n} value={n}>{METHOD_LABELS[n]}</option>)}</select>
      </label>
      <label className="field">Mobile Money number<input name="payer" type="tel" defaultValue={`+${phone}`} required /></label>
    </>
  );
}
