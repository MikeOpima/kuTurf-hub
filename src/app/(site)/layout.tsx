import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { Arrow, Person } from "@/components/icons";
import { SiteBar } from "@/components/site-bar";
import { currentUser } from "@/lib/auth/session";
import { signOutAction } from "../sign-in/actions";

const LINK = "flex min-h-11 items-center hover:text-turf";

export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SiteBar
        home="/"
        links={
          <>
            <Link href="/" className={LINK}>Home</Link>
            <Link href="/#turfs" className={LINK}>Turfs</Link>
            <Link href="/#how-it-works" className={LINK}>How it works</Link>
            <Link href="/bookings" className={LINK}>My bookings</Link>
          </>
        }
      >
        <Suspense>
          <Account />
        </Suspense>
        <Link href="/#turfs" className="button"><span>Book<span className="max-sm:hidden"> a pitch</span></span><Arrow /></Link>
      </SiteBar>
      <div className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 has-[[data-wide]]:max-w-none has-[[data-wide]]:p-0 sm:py-12">{children}</div>
      <footer className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-x-6 px-4 py-6 text-sm text-muted sm:px-8">
        <p>KuTurf Hub. Football pitches across Uganda.</p>
        <Link href="/admin" className={LINK}>Turf admin</Link>
      </footer>
    </>
  );
}

async function Account() {
  const user = await currentUser();
  return (
    <>
      {user && <div className="max-lg:hidden"><ActionForm action={signOutAction} submit="Sign out" tone="quiet" /></div>}
      <Link href={user ? "/bookings" : "/sign-in"} aria-label={user ? "My bookings" : "Sign in"} className="grid size-11 place-items-center rounded-full hover:text-turf">
        <Person />
      </Link>
    </>
  );
}
