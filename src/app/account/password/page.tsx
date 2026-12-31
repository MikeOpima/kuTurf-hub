import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { EntryPanel } from "@/components/entry-panel";
import { requireSignedIn } from "@/lib/auth/session";
import { changePasswordAction } from "./actions";

export const metadata: Metadata = { title: "Change password | KuTurf Hub" };

export default async function PasswordPage() {
  const user = await requireSignedIn();
  return (
    <EntryPanel>
      <div>
        <h1 className="title">Change your password</h1>
        {user.mustChangePassword && <p className="mt-2 text-muted">Replace your temporary password to continue.</p>}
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
    </EntryPanel>
  );
}
