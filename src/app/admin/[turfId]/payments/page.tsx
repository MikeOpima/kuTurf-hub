import { ActionForm } from "@/components/action-form";
import { requireTurf } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { METHOD_LABELS, REFUND_LABELS } from "@/lib/labels";
import { getMatchTotals, getOwed, listPayments, listPayouts, listRefundsDue } from "@/lib/payments/accounts";
import { formatDay, formatTime, formatUgx, isDate, kampalaDate } from "@/lib/time";
import { cashRefundPaidAction, voidCashAction } from "../actions";

const STATUS: Record<string, string> = { PENDING: "Waiting", SUCCESSFUL: "Received", FAILED: "Failed", VOID: "Removed" };

export default async function PaymentsPage({ params, searchParams }: PageProps<"/admin/[turfId]/payments">) {
  const { turf } = await requireTurf((await params).turfId, "ADMIN");
  const asked = await searchParams;
  const today = kampalaDate(new Date());
  const from = isDate(asked.from) ? asked.from : `${today.slice(0, 8)}01`;
  const to = isDate(asked.to) ? asked.to : today;
  const pool = getPool();
  const [totals, payments, owed, payouts, refunds] = await Promise.all([
    getMatchTotals(pool, turf.id, from, to),
    listPayments(pool, turf.id, from, to),
    getOwed(pool, turf.id),
    listPayouts(pool, turf.id),
    listRefundsDue(pool, turf.id),
  ]);
  const figures = [
    ["Expected", totals.expectedUgx],
    ["Received by Mobile Money", totals.mobileUgx],
    ["Received in cash", totals.cashUgx],
    ["Not paid yet", totals.unpaidUgx],
  ] as const;

  return (
    <main className="flex flex-col gap-5">
      <h1 className="text-lg font-semibold">Payments</h1>
      <form className="flex flex-wrap items-end gap-3">
        <label className="field">From<input key={from} type="date" name="from" defaultValue={from} required /></label>
        <label className="field">To<input key={to} type="date" name="to" defaultValue={to} required /></label>
        <button className="button button-quiet">Show</button>
      </form>

      <section className="card">
        <h2 className="mb-2 font-semibold">{totals.matches} {totals.matches === 1 ? "match" : "matches"} on these dates</h2>
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {figures.map(([label, amount]) => (
            <div key={label} className="flex justify-between gap-3">
              <dt className="text-muted">{label}</dt>
              <dd className="font-medium tabular-nums">{formatUgx(amount)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="card">
        <h2 className="mb-2 font-semibold">Held by KuTurf Hub for you</h2>
        <p>{formatUgx(owed.nowUgx)} ready to be paid to you, from finished or cancelled bookings</p>
        <p className="text-muted">{formatUgx(owed.upcomingUgx)} for matches still to be played</p>
        {payouts.length > 0 && (
          <details>
            <summary>Money already sent to you</summary>
            <ul>
              {payouts.map((p) => <li key={p.id} className="py-1">{formatDay(kampalaDate(p.paidAt))}: {formatUgx(p.amountUgx)}, reference {p.reference}</li>)}
            </ul>
          </details>
        )}
      </section>

      {refunds.length > 0 && (
        <section className="card">
          <h2 className="mb-2 font-semibold">Cash to give back</h2>
          <ul className="divide-y divide-line">
            {refunds.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <p>{formatUgx(r.amountUgx)} to {r.name}{r.phone && `, +${r.phone}`}. {REFUND_LABELS[r.reason]}</p>
                <ActionForm action={cashRefundPaidAction} submit="Mark as given back" tone="quiet">
                  <input type="hidden" name="turfId" value={turf.id} />
                  <input type="hidden" name="refundId" value={r.id} />
                </ActionForm>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2 className="mb-2 font-semibold">Payments made on these dates</h2>
        {payments.length === 0 && <p>No payments on these dates.</p>}
        <ul className="divide-y divide-line">
          {payments.map((p) => (
            <li key={p.id} className="py-3">
              <p className="flex flex-wrap justify-between gap-x-3">
                <span className="font-medium">{p.name}</span>
                <span className="tabular-nums">{formatUgx(p.amountUgx)}</span>
              </p>
              <p className="text-sm text-muted">
                {STATUS[p.status]}, {METHOD_LABELS[p.method]}, {formatDay(kampalaDate(p.createdAt))} {formatTime(p.createdAt)}. For {formatDay(kampalaDate(p.startsAt))} {formatTime(p.startsAt)}
              </p>
              {p.canVoid && (
                <details className="text-sm">
                  <summary>Entered by mistake?</summary>
                  <ActionForm action={voidCashAction} submit="Remove this cash record" tone="danger">
                    <input type="hidden" name="turfId" value={turf.id} />
                    <input type="hidden" name="paymentId" value={p.id} />
                  </ActionForm>
                </details>
              )}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
