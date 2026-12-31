import { createHash, timingSafeEqual } from "node:crypto";
import { getPool } from "@/lib/db";
import { syncOpenPayments } from "@/lib/payments/core";
import { getProvider } from "@/lib/payments/provider";

const digest = (value: string) => createHash("sha256").update(value).digest();

/** For a scheduler, with "Authorization: Bearer <CRON_SECRET>". */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  const sent = request.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(sent), digest(`Bearer ${secret}`))) {
    return new Response("Not found", { status: 404 });
  }
  const provider = getProvider(getPool());
  return Response.json(provider ? await syncOpenPayments(getPool(), provider) : { checked: 0, failed: 0 });
}
