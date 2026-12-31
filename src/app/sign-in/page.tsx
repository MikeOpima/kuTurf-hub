import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { EntryPanel } from "@/components/entry-panel";
import { DEMO_ACCOUNTS, demoPassword, isDemoUnfinished } from "@/lib/demo";
import { safePath } from "@/lib/form";
import { signInAction } from "./actions";

export const metadata: Metadata = { title: "Sign in | KuTurf Hub" };

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <EntryPanel>
      <div>
        <h1 className="title">Sign in</h1>
      </div>
      <Suspense>
        <SignInForm searchParams={searchParams} />
      </Suspense>
      <p className="text-sm text-muted">Forgotten your password? Ask KuTurf Hub for a temporary one.</p>
    </EntryPanel>
  );
}

async function SignInForm({ searchParams }: Pick<PageProps<"/sign-in">, "searchParams">) {
  const params = await searchParams;
  const next = safePath(params.next);
  const demoAccount = demoPassword() ? DEMO_ACCOUNTS.find((account) => account.phone === params.as) : undefined;
  return (
    <>
      {isDemoUnfinished() && (
        <p className="rounded-xl bg-raised p-4">
          <strong>This demo isn&apos;t finished.</strong> In Netlify, add an environment variable called
          DEMO_PASSWORD with at least 8 characters, then deploy again.
        </p>
      )}
      {demoPassword() && <DemoAccounts chosen={demoAccount?.phone} next={next} />}
      <ActionForm action={signInAction} submit="Sign in">
        {next && <input type="hidden" name="next" value={next} />}
        <label className="field">
          Phone number
          <input name="phone" type="tel" autoComplete="username" placeholder="0772 123456" required
            key={demoAccount?.phone} defaultValue={demoAccount && localPhone(demoAccount.phone)} />
        </label>
        <label className="field">
          {demoAccount ? "Demo password (the DEMO_PASSWORD set in Netlify)" : "Password"}
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
      </ActionForm>
      <p>New here? <Link href={next ? `/sign-up?next=${encodeURIComponent(next)}` : "/sign-up"} className="link">Create an account</Link></p>
    </>
  );
}

const localPhone = (phone: string) => `0${phone.slice(3, 6)} ${phone.slice(6)}`;

function DemoAccounts({ chosen, next }: { chosen?: string; next: string | null }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-medium">Choose who to try the demo as</h2>
      {DEMO_ACCOUNTS.map((account) => (
        <Link
          key={account.phone}
          href={`/sign-in?as=${account.phone}${next ? `&next=${encodeURIComponent(next)}` : ""}`}
          aria-current={account.phone === chosen || undefined}
          className="block rounded-xl bg-raised px-4 py-3 transition-colors hover:bg-turf-tint aria-[current]:bg-turf-tint aria-[current]:outline-2 aria-[current]:outline-turf"
        >
          <span className="block font-medium">{account.name}</span>
          <span className="text-sm text-muted">{account.does}</span>
        </Link>
      ))}
    </section>
  );
}
