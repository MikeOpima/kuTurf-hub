import "server-only";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getPool } from "../db";
import { isId } from "../form";
import { endSession, findSessionUser, getTurfAccess, SESSION_DAYS, type TurfRole, type User } from "./accounts";

const COOKIE = "kuturf_session";

const currentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? findSessionUser(getPool(), token) : null;
});

export async function setSessionCookie(token: string) {
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function clearSession() {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) await endSession(getPool(), token);
  store.delete(COOKIE);
}

/** For the change-password page only; everything else uses requireUser. */
export async function requireSignedIn(): Promise<User> {
  return (await currentUser()) ?? redirect("/sign-in");
}

export async function requireUser(): Promise<User> {
  const user = await requireSignedIn();
  if (user.mustChangePassword) redirect("/account/password");
  return user;
}

/** Every page and action for a turf calls this. Outsiders see "not found". */
export async function requireTurf(turfId: unknown, needs: TurfRole = "STAFF") {
  const user = await requireUser();
  const turf = isId(turfId) ? await getTurfAccess(getPool(), user, turfId) : null;
  if (!turf || (needs === "ADMIN" && turf.role !== "ADMIN")) notFound();
  return { user, turf };
}
