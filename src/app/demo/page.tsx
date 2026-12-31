import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { getPool } from "@/lib/db";
import { DEMO_ACCOUNTS, demoPassword, isDemoReady } from "@/lib/demo";
import { setUpDemoAction } from "./actions";

export const metadata: Metadata = { title: "Try the demo | KuTurf Hub" };

export default function DemoPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-4 py-12">
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Demo />
      </Suspense>
    </main>
  );
}

async function Demo() {
  await connection();
  if (!demoPassword()) notFound();
  if (!(await isDemoReady(getPool()))) {
    return (
      <>
        <h1 className="text-2xl font-semibold">Set up the demo</h1>
        <p>This adds two sample turfs with free times, and three accounts to sign in with.</p>
        <ActionForm action={setUpDemoAction} submit="Set up the demo" />
      </>
    );
  }
  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">Try the demo</h1>
        <p className="text-muted">Sign in with one of these numbers and the demo password you were given.</p>
      </div>
      <ul className="flex flex-col gap-3">
        {DEMO_ACCOUNTS.map((account) => (
          <li key={account.phone} className="card">
            <span className="block font-medium">{account.name}: 0{account.phone.slice(3, 6)} {account.phone.slice(6)}</span>
            <span className="text-sm text-muted">{account.does}</span>
          </li>
        ))}
      </ul>
      <Link href="/sign-in" className="button">Sign in</Link>
    </>
  );
}
