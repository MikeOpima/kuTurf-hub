import Link from "next/link";
import type { ReactNode } from "react";
import { Mark } from "./icons";

/** One centred panel, for pages with a single thing to do, such as signing in. */
export function EntryPanel({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-5 px-4 py-10">
      <Link href="/" className="flex min-h-11 items-center gap-2.5 self-start font-semibold tracking-[-0.02em]">
        <Mark />
        KuTurf Hub
      </Link>
      <div className="card flex flex-col gap-6 sm:p-8">{children}</div>
    </main>
  );
}
