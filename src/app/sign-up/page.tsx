import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { EntryPanel } from "@/components/entry-panel";
import { safePath } from "@/lib/form";
import { signUpAction } from "../sign-in/actions";

export const metadata: Metadata = { title: "Create an account | KuTurf Hub" };

export default function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  return (
    <EntryPanel>
      <div>
        <h1 className="title">Create an account</h1>
        <p className="mt-2 text-muted">Only the person booking needs one.</p>
      </div>
      <Suspense>
        <SignUpForm searchParams={searchParams} />
      </Suspense>
    </EntryPanel>
  );
}

async function SignUpForm({ searchParams }: Pick<PageProps<"/sign-up">, "searchParams">) {
  const next = safePath((await searchParams).next);
  return (
    <>
      <ActionForm action={signUpAction} submit="Create account">
        {next && <input type="hidden" name="next" value={next} />}
        <label className="field">Your name<input name="fullName" autoComplete="name" maxLength={120} required /></label>
        <label className="field">Phone number<input name="phone" type="tel" autoComplete="username" placeholder="0772 123456" required /></label>
        <label className="field">Password, at least 8 characters<input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
      </ActionForm>
      <p>Already have one? <Link href={next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in"} className="link">Sign in</Link></p>
    </>
  );
}
