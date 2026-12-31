import Link from "next/link";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { Arrow, Person } from "@/components/icons";
import { SiteBar } from "@/components/site-bar";
import { listTurfs } from "@/lib/auth/accounts";
import { currentUser } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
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
      <footer className="mx-auto flex w-full max-w-7xl px-4 py-6 text-sm text-muted sm:px-8">
        <p>KuTurf Hub. Football pitches across Uganda.</p>
      </footer>
    </>
  );
}

async function Account() {
  const user = await currentUser();
  const isOnTeam = user && (user.isPlatformAdmin || (await listTurfs(getPool(), user)).length > 0);
  const [href, name] = !user ? ["/sign-in", "Sign in"] : isOnTeam ? ["/admin", "My turfs"] : ["/bookings", "My bookings"];
  return (
    <>
      {isOnTeam && <Link href="/admin" className={`label px-2 max-lg:hidden ${LINK}`}>My turfs</Link>}
      {user && <div className="max-lg:hidden"><ActionForm action={signOutAction} submit="Sign out" tone="quiet" /></div>}
      <Link href={href} aria-label={name} title={name} className="grid size-11 place-items-center rounded-full hover:text-turf">
        <Person />
      </Link>
    </>
  );
}
