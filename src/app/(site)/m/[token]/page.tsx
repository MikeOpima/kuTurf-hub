import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MatchDetails } from "@/components/match-details";
import { MatchStats } from "@/components/match-stats";
import { getPool } from "@/lib/db";
import { getSharedMatch } from "@/lib/player/bookings";

export const metadata: Metadata = { title: "Your match | KuTurf Hub", robots: { index: false }, referrer: "no-referrer" };

export default async function SharedMatchPage({ params }: PageProps<"/m/[token]">) {
  const { token } = await params;
  const match = await getSharedMatch(getPool(), token);
  if (!match) notFound();
  return (
    <main className="flex flex-col gap-5">
      <MatchDetails match={match} />
      <MatchStats bookingId={match.id} />
    </main>
  );
}
