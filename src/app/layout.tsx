import type { Metadata } from "next";
import Link from "next/link";
import { demoPassword } from "@/lib/demo";
import "./globals.css";

export const metadata: Metadata = {
  title: "KuTurf Hub",
  description: "Book football pitches across Uganda and pay with Mobile Money.",
  robots: demoPassword() ? { index: false } : undefined,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        {demoPassword() && (
          <p className="bg-ink px-4 py-2 text-center text-sm text-white">
            Demo: no real money moves. <Link href="/sign-in" className="underline underline-offset-2">Choose a demo account</Link>
          </p>
        )}
        {children}
      </body>
    </html>
  );
}
