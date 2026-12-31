import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { safePath } from "@/lib/form";
import { signInAction } from "./actions";

export const metadata: Metadata = { title: "Sign in | KuTurf Hub" };

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-12">
      <div>
        <Link href="/" className="font-semibold text-turf">KuTurf Hub</Link>
        <h1 className="text-2xl font-semibold">Sign in</h1>
      </div>
      <Suspense>
        <SignInForm searchParams={searchParams} />
      </Suspense>
      <p className="text-sm text-muted">Forgotten your password? Ask KuTurf Hub for a temporary one.</p>
    </main>
  );
}

async function SignInForm({ searchParams }: Pick<PageProps<"/sign-in">, "searchParams">) {
  const next = safePath((await searchParams).next);
  return (
    <>
      <ActionForm action={signInAction} submit="Sign in">
        {next && <input type="hidden" name="next" value={next} />}
        <label className="field">
          Phone number
          <input name="phone" type="tel" autoComplete="username" placeholder="0772 123456" required />
        </label>
        <label className="field">
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
      </ActionForm>
      <p>New here? <Link href={next ? `/sign-up?next=${encodeURIComponent(next)}` : "/sign-up"} className="link">Create an account</Link></p>
    </>
  );
}
