import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { currentUser } from "@/lib/auth/session";
import { signOutAction } from "../sign-in/actions";

export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex min-h-14 w-full max-w-3xl items-center justify-between gap-4 px-4 py-1">
          <Link href="/" className="font-semibold text-turf">KuTurf Hub</Link>
          <Suspense>
            <Account />
          </Suspense>
        </div>
      </header>
      <div className="mx-auto w-full max-w-3xl px-4 py-5">{children}</div>
    </>
  );
}

async function Account() {
  if (!(await currentUser())) return <Link href="/sign-in" className="py-3 text-sm">Sign in</Link>;
  return (
    <div className="flex items-center gap-4 text-sm">
      <Link href="/bookings" className="py-3">My bookings</Link>
      <ActionForm action={signOutAction} submit="Sign out" tone="quiet" />
    </div>
  );
}
