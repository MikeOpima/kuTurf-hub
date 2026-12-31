import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { signInAction } from "./actions";

export const metadata: Metadata = { title: "Sign in | KuTurf Hub" };

export default function SignInPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-12">
      <div>
        <p className="font-semibold text-turf">KuTurf Hub</p>
        <h1 className="text-2xl font-semibold">Sign in to manage your turf</h1>
      </div>
      <ActionForm action={signInAction} submit="Sign in">
        <label className="field">
          Phone number
          <input name="phone" type="tel" autoComplete="username" placeholder="0772 123456" required />
        </label>
        <label className="field">
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
      </ActionForm>
      <p className="text-sm text-muted">Forgotten your password? Ask KuTurf Hub for a temporary one.</p>
    </main>
  );
}
