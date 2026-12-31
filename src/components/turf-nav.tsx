"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function TurfNav({ turfId, isAdmin }: { turfId: string; isAdmin: boolean }) {
  const path = usePathname();
  const base = `/admin/${turfId}`;
  const links = [
    { href: base, label: "Bookings" },
    { href: `${base}/regulars`, label: "Regular teams" },
    ...(isAdmin
      ? [
          { href: `${base}/pitches`, label: "Pitches" },
          { href: `${base}/payments`, label: "Payments" },
          { href: `${base}/team`, label: "Team" },
          { href: `${base}/settings`, label: "Settings" },
        ]
      : []),
  ];
  return (
    <nav aria-label="Turf" className="-mx-4 flex overflow-x-auto border-b border-line px-4">
      {links.map(({ href, label }) => {
        const current = href === base ? path === base : path.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className="flex min-h-11 items-center border-b-2 border-transparent px-3 whitespace-nowrap first:pl-0 aria-[current]:border-turf aria-[current]:font-medium"
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
