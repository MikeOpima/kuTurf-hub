"use server";

import { notFound } from "next/navigation";
import type { ActionState } from "@/components/action-form";
import { createTurf, resetPassword } from "@/lib/admin/turfs";
import { requireUser } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { phone, text } from "@/lib/form";
import { runAction } from "@/lib/run-action";

async function requirePlatformAdmin() {
  if (!(await requireUser()).isPlatformAdmin) notFound();
}

export async function createTurfAction(_: ActionState, form: FormData) {
  await requirePlatformAdmin();
  return runAction(async () => {
    const name = text(form, "name", "the turf's name", 120);
    const { existingAccount } = await createTurf(getPool(), name, text(form, "location", "the location", 150), {
      fullName: text(form, "adminName", "the admin's name", 120),
      phone: phone(form, "adminPhone"),
      temporaryPassword: String(form.get("temporaryPassword") ?? ""),
    });
    return existingAccount
      ? `${name} added. That phone number already had an account, named ${existingAccount}, which is now its admin. If that isn't the right person, change the turf's team now.`
      : `${name} added. Give its admin their phone number and temporary password to sign in.`;
  });
}

export async function resetPasswordAction(_: ActionState, form: FormData) {
  await requirePlatformAdmin();
  return runAction(async () => {
    await resetPassword(getPool(), phone(form, "phone"), String(form.get("temporaryPassword") ?? ""));
    return "Password reset. They must choose a new one when they sign in.";
  });
}
