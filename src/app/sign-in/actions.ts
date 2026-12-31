"use server";

import type { ActionState } from "@/components/action-form";
import { getStartPage, signIn, signUp } from "@/lib/auth/accounts";
import { clearSession, setSessionCookie } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { prepareDemo } from "@/lib/demo";
import { UserError } from "@/lib/errors";
import { phone, safePath, text } from "@/lib/form";

export async function signInAction(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const password = String(form.get("password") ?? "");
    if (!password || password.length > 200) throw new UserError("Enter your password.");
    await prepareDemo(getPool());
    return await startSession(await signIn(getPool(), phone(form, "phone"), password), form);
  } catch (error) {
    return explain(error);
  }
}

export async function signUpAction(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const name = text(form, "fullName", "your name", 120);
    const token = await signUp(getPool(), name, phone(form, "phone"), String(form.get("password") ?? ""));
    return await startSession(token, form);
  } catch (error) {
    return explain(error);
  }
}

/** The code, such as 42P01 from the database, helps whoever runs the site and reveals nothing private. */
function explain(error: unknown): ActionState {
  if (error instanceof UserError) return { error: error.message };
  console.error(error);
  const code = (error as { code?: unknown } | null)?.code;
  const detail = typeof code === "string" && /^\w{3,30}$/.test(code) ? ` Error code: ${code}.` : "";
  return { error: `Something went wrong on our side. Try again in a minute.${detail}` };
}

async function startSession(token: string, form: FormData): Promise<ActionState> {
  await setSessionCookie(token);
  return { goTo: safePath(form.get("next")) ?? (await getStartPage(getPool(), token)) };
}

export async function signOutAction(): Promise<ActionState> {
  await clearSession();
  return { goTo: "/sign-in" };
}
