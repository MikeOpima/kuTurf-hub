import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { requireSignedIn } from "@/lib/auth/session";
import { changePasswordAction } from "./actions";

export const metadata: Metadata = { title: "Change password | KuTurf Hub" };

export default async function PasswordPage() {
  const user = await requireSignedIn();
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-12">
      <div>
        <h1 className="text-2xl font-semibold">Change your password</h1>
        {user.mustChangePassword && <p className="mt-1 text-muted">Replace your temporary password to continue.</p>}
      </div>
      <ActionForm action={changePasswordAction} submit="Change password">
        <label className="field">
          Current password
          <input name="current" type="password" autoComplete="current-password" required />
        </label>
        <label className="field">
          New password, at least 8 characters
          <input name="next" type="password" autoComplete="new-password" minLength={8} required />
        </label>
        <label className="field">
          New password again
          <input name="repeat" type="password" autoComplete="new-password" minLength={8} required />
        </label>
      </ActionForm>
    </main>
  );
}
