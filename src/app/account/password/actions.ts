"use server";

import type { ActionState } from "@/components/action-form";
import { changePassword, getStartPage } from "@/lib/auth/accounts";
import { requireSignedIn, setSessionCookie } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { UserError } from "@/lib/errors";

export async function changePasswordAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireSignedIn();
  try {
    const next = String(form.get("next") ?? "");
    if (next !== form.get("repeat")) throw new UserError("The two new passwords don't match.");
    const current = String(form.get("current") ?? "");
    const token = await changePassword(getPool(), user.id, current, next);
    await setSessionCookie(token);
    return { goTo: await getStartPage(getPool(), token) };
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    throw error;
  }
}
