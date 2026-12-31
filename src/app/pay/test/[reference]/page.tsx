import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { getProvider } from "@/lib/payments/provider";
import { formatUgx } from "@/lib/time";

export const metadata: Metadata = { title: "Test payment | KuTurf Hub", robots: { index: false } };

async function getTestPayment(reference: string, userId: string) {
  if (getProvider(getPool())?.name !== "SIMULATOR" || !/^[0-9a-f-]{36}$/.test(reference)) return null;
  const { rows } = await getPool().query<{ bookingId: string; amountUgx: number }>(
    `SELECT b.id AS "bookingId", s.amount_ugx AS "amountUgx" FROM simulated_payments s
     JOIN payments p ON p.reference_id = s.reference_id JOIN bookings b ON b.id = p.booking_id
     WHERE s.reference_id = $1 AND b.booked_by = $2`,
    [reference, userId],
  );
  return rows[0] ?? null;
}

async function answer(reference: string, status: "SUCCESSFUL" | "FAILED") {
  "use server";
  const payment = await getTestPayment(reference, (await requireUser()).id);
  if (!payment) notFound();
  await getPool().query("UPDATE simulated_payments SET status = $2 WHERE reference_id = $1 AND status = 'PENDING'", [reference, status]);
  redirect(`/bookings/${payment.bookingId}`);
}

export default async function TestPaymentPage({ params }: PageProps<"/pay/test/[reference]">) {
  const { reference } = await params;
  const payment = await getTestPayment(reference, (await requireUser()).id);
  if (!payment) notFound();
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 px-4 py-12">
      <p className="rounded-md bg-ink px-3 py-2 text-white">Test payment. No real money moves.</p>
      <h1 className="text-2xl font-semibold">Pay {formatUgx(payment.amountUgx)}?</h1>
      <p>With a real payment company, this is where the player approves with their Mobile Money PIN.</p>
      <form action={answer.bind(null, reference, "SUCCESSFUL")}><button className="button w-full">Approve</button></form>
      <form action={answer.bind(null, reference, "FAILED")}><button className="button button-quiet w-full">Decline</button></form>
    </main>
  );
}
