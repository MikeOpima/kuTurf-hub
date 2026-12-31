import "server-only";
import { headers } from "next/headers";

/** The site's public address, without a trailing slash. */
export async function getAppUrl(): Promise<string> {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, "");
  const requested = await headers();
  const host = requested.get("host") ?? "localhost:3000";
  const local = /^(localhost|127\.|192\.168\.|10\.)/.test(host);
  return `${requested.get("x-forwarded-proto")?.split(",")[0] ?? (local ? "http" : "https")}://${host}`;
}
