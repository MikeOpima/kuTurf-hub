import Link from "next/link";
import type { ReactNode } from "react";
import { Mark } from "./icons";

/** The floating bar shared by the public site and the admin pages. */
export function SiteBar({ home, links, children }: { home: string; links?: ReactNode; children: ReactNode }) {
  return (
    <header className="sticky top-3 z-20 mx-3 mt-3 sm:top-4 sm:mx-4 sm:mt-4">
      <div className="bar mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-3 py-2 pr-3 pl-4">
        <Link href={home} className="flex min-h-11 items-center gap-2.5 font-semibold tracking-[-0.02em]">
          <Mark className="size-8 shrink-0" />
          <span className={links ? "whitespace-nowrap" : "whitespace-nowrap max-[26rem]:sr-only"}>KuTurf Hub</span>
        </Link>
        {links && <nav aria-label="Main" className="label hidden items-center gap-8 md:flex">{links}</nav>}
        <div className="flex items-center gap-1 sm:gap-2">{children}</div>
      </div>
    </header>
  );
}
