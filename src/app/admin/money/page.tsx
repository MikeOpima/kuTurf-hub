import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { requireUser } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { REFUND_LABELS } from "@/lib/labels";
import { listOwed, listRefundsDue } from "@/lib/payments/accounts";
import { formatUgx } from "@/lib/time";
import { payoutAction, refundPaidAction } from "../actions";

export const metadata: Metadata = { title: "Money owed | KuTurf Hub" };

export default async function MoneyPage() {
  if (!(await requireUser()).isPlatformAdmin) notFound();
  const [owed, refunds] = await Promise.all([listOwed(getPool()), listRefundsDue(getPool(), null)]);
  return (
    <main className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold">Money owed</h1>
        <p className="text-muted">Send the money yourself first, then record it here. This page doesn&apos;t move any money.</p>
      </div>
      <section>
        <h2 className="mb-3 text-lg font-semibold">To turfs</h2>
        <ul className="grid items-start gap-3 md:grid-cols-2">
          {owed.map((turf) => (
            <li key={turf.turfId} className="card">
              <p className="font-medium">{turf.name}</p>
              <p>{formatUgx(turf.nowUgx)} owed for finished matches</p>
              <p className="text-sm text-muted">{formatUgx(turf.upcomingUgx)} held for matches still to be played</p>
              {turf.nowUgx > 0 && (
                <details>
                  <summary>Record a payout</summary>
                  <ActionForm key={turf.nowUgx} action={payoutAction} submit="Record payout">
                    <input type="hidden" name="turfId" value={turf.turfId} />
                    <label className="field">Amount sent, UGX<input name="amount" inputMode="numeric" defaultValue={turf.nowUgx} required /></label>
                    <label className="field">Transaction reference<input name="reference" maxLength={120} required /></label>
                  </ActionForm>
                </details>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="mb-3 text-lg font-semibold">Refunds to players</h2>
        {refunds.length === 0 && <p>No refunds are due.</p>}
        <ul className="grid items-start gap-3 md:grid-cols-2">
          {refunds.map((refund) => (
            <li key={refund.id} className="card">
              <p className="font-medium">{formatUgx(refund.amountUgx)} to {refund.name}{refund.phone && `, +${refund.phone}`}</p>
              <p className="text-sm text-muted">{REFUND_LABELS[refund.reason]}, {refund.turfName}</p>
              <details>
                <summary>Mark as refunded</summary>
                <ActionForm action={refundPaidAction} submit="Mark as refunded">
                  <input type="hidden" name="refundId" value={refund.id} />
                  <label className="field">Transaction reference<input name="reference" maxLength={120} required /></label>
                </ActionForm>
              </details>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
