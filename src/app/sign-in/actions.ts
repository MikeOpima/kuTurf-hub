"use server";

import type { ActionState } from "@/components/action-form";
import { signIn } from "@/lib/auth/accounts";
import { clearSession, setSessionCookie } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { phone } from "@/lib/form";

export async function signInAction(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const password = String(form.get("password") ?? "");
    if (!password || password.length > 200) throw new UserError("Enter your password.");
    await setSessionCookie(await signIn(getPool(), phone(form, "phone"), password));
    return { goTo: "/admin" };
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
}

export async function signOutAction(): Promise<ActionState> {
  await clearSession();
  return { goTo: "/sign-in" };
}
