"use server";

import type { ActionState } from "@/components/action-form";
import { getStartPage, signIn, signUp } from "@/lib/auth/accounts";
import { clearSession, setSessionCookie } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { phone, safePath, text } from "@/lib/form";

export async function signInAction(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const password = String(form.get("password") ?? "");
    if (!password || password.length > 200) throw new UserError("Enter your password.");
    return await startSession(await signIn(getPool(), phone(form, "phone"), password), form);
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
}

export async function signUpAction(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const name = text(form, "fullName", "your name", 120);
    const token = await signUp(getPool(), name, phone(form, "phone"), String(form.get("password") ?? ""));
    return await startSession(token, form);
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
}

async function startSession(token: string, form: FormData): Promise<ActionState> {
  await setSessionCookie(token);
  return { goTo: safePath(form.get("next")) ?? (await getStartPage(getPool(), token)) };
}

export async function signOutAction(): Promise<ActionState> {
  await clearSession();
  return { goTo: "/sign-in" };
}
