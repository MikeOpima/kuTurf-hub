import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { ActionForm } from "@/components/action-form";
import { PayFields } from "@/components/pay-fields";
import { PaymentWatcher } from "@/components/payment-watcher";
import { MatchDetails } from "@/components/match-details";
import { MatchStats } from "@/components/match-stats";
import { ShareButton } from "@/components/share-button";
import { getAppUrl } from "@/lib/app-url";
import { requireUser } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { isId } from "@/lib/form";
import { getProvider } from "@/lib/payments/provider";
import { getOwnMatch, MAX_TEAMS, type OwnMatch } from "@/lib/player/bookings";
import { formatDay, formatTime, formatUgx, kampalaDate } from "@/lib/time";
import { cancelOwnAction, payAction, replaceLinkAction, saveTeamsAction } from "../actions";

export default async function BookingPage({ params }: PageProps<"/bookings/[bookingId]">) {
  const { bookingId } = await params;
  const user = await requireUser(`/bookings/${encodeURIComponent(bookingId)}`);
  const match = isId(bookingId) ? await getOwnMatch(getPool(), user.id, bookingId) : null;
  if (!match) notFound();
  const active = match.status === "CONFIRMED";
  const url = `${await getAppUrl()}/m/${match.shareToken}`;
  // An image rather than inline SVG, so people can press and hold to save it.
  const qr = active ? await QRCode.toDataURL(url, { width: 480, margin: 2 }) : null;
  const text = `${match.teams.map((team) => team.name).join(" v ")}: ${formatDay(kampalaDate(match.startsAt))}, ${formatTime(match.startsAt)} at ${match.turf.name}`;
  const bookingField = <input type="hidden" name="bookingId" value={match.id} />;

  return (
    <main className="flex flex-col gap-5">
      <MatchDetails match={match} />
      <MatchStats bookingId={match.id} />
      <Payment match={match} phone={user.phone} />
      {active && qr && (
        <>
          <section className="card flex flex-col items-center gap-3 text-center">
            <h2 className="text-lg font-semibold">Share with your team</h2>
            <p>Teammates scan this to see the match, teams and players. They don&apos;t need an account.</p>
            {/* eslint-disable-next-line @next/next/no-img-element -- generated here, nothing to optimise */}
            <img src={qr} alt="QR code that opens this match's page" width={240} height={240} />
            <a href={url} className="link text-sm break-all">{url}</a>
            <div className="flex flex-wrap justify-center gap-2">
              <ShareButton url={url} text={text} />
              <a href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`} className="button button-quiet">WhatsApp</a>
            </div>
            <details className="text-sm">
              <summary>Shared it with the wrong person?</summary>
              <p className="mb-2">A new link stops the old link and QR code from working.</p>
              <ActionForm action={replaceLinkAction} submit="Make a new link" tone="quiet">{bookingField}</ActionForm>
            </details>
          </section>

          <section className="card">
            <h2 className="mb-3 text-lg font-semibold">Teams and players</h2>
            <ActionForm action={saveTeamsAction} submit="Save teams">
              {bookingField}
              <div className="grid gap-4 sm:grid-cols-2">
                {Array.from({ length: MAX_TEAMS }, (_, i) => (
                  <fieldset key={i} className="flex flex-col gap-2">
                    <legend className="sr-only">Team {i + 1}</legend>
                    <label className="field">Team {i + 1}{i > 0 && ", optional"}<input name="team" defaultValue={match.teams[i]?.name} maxLength={80} required={i === 0} /></label>
                    <label className="field">Players, one per line<textarea name="players" rows={i < 2 ? 5 : 2} defaultValue={match.teams[i]?.players.join("\n")} className="py-2" /></label>
                  </fieldset>
                ))}
              </div>
            </ActionForm>
          </section>

          <section className="card">
            {match.canCancel ? (
              <details>
                <summary>Cancel this booking</summary>
                <p className="mb-2">This frees the slot for someone else and can&apos;t be undone.{match.depositUgx > 0 && ` Your ${formatUgx(match.depositUgx)} deposit isn't refunded.`}</p>
                <ActionForm action={cancelOwnAction} submit="Yes, cancel it" tone="danger">{bookingField}</ActionForm>
              </details>
            ) : (
              <p>Bookings here can be cancelled up to {match.cancellationNoticeHours} hours before the match. To change this one, call the turf.</p>
            )}
          </section>
        </>
      )}
    </main>
  );
}

function Payment({ match, phone }: { match: OwnMatch; phone: string }) {
  const left = match.totalUgx - match.paidUgx;
  const held = match.status === "HELD";
  const canPay = Boolean(getProvider(getPool())) && left > 0 && match.endsAt > new Date() && (held || match.status === "CONFIRMED");
  return (
    <section className="card flex flex-col gap-3">
      <h2 className="text-lg font-semibold">Payment</h2>
      {match.lastPayment === "PENDING" && <PaymentWatcher bookingId={match.id} />}
      {held && match.holdExpiresAt && <p>Your slot is held until {formatTime(match.holdExpiresAt)}.</p>}
      {match.hasOpenPayment ? (
        <p role="status">Checking your payment. If your phone asks, enter your Mobile Money PIN to approve it.</p>
      ) : (
        match.lastPayment === "FAILED" && canPay && <p className="text-danger">That payment didn&apos;t go through. You can try again.</p>
      )}
      <p>
        Price {formatUgx(match.totalUgx)}, paid {formatUgx(match.paidUgx)}
        {match.status === "CONFIRMED" && left > 0 && `, ${formatUgx(left)} left to pay at the turf`}
      </p>
      {match.refundDueUgx > 0 && <p>{formatUgx(match.refundDueUgx)} is owed back to you.</p>}
      {match.refundPaidUgx > 0 && <p>{formatUgx(match.refundPaidUgx)} has been refunded to you.</p>}
      {canPay && !match.hasOpenPayment && (
        <details open={held}>
          <summary>{held ? "Pay to confirm your booking" : "Pay the rest now"}</summary>
          <ActionForm action={payAction} submit="Pay with Mobile Money">
            <input type="hidden" name="bookingId" value={match.id} />
            <PayFields phone={phone} totalUgx={left} depositUgx={held ? match.depositUgx : left} />
          </ActionForm>
        </details>
      )}
    </section>
  );
}
