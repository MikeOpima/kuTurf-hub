import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import Link from "next/link";
import { demoPassword } from "@/lib/demo";
import "./globals.css";

// Downloaded when the site is built, then served from our own address.
const inter = Inter({ subsets: ["latin"], axes: ["opsz"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "KuTurf Hub",
  description: "Book football pitches across Uganda and pay with Mobile Money.",
  robots: demoPassword() ? { index: false } : undefined,
};

export const viewport: Viewport = { themeColor: "#3b4444" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        {demoPassword() && (
          <p className="bg-night px-4 py-2 text-center text-sm text-white">
            Demo: no real money moves. <Link href="/sign-in" className="underline underline-offset-2">Choose a demo account</Link>
          </p>
        )}
        {children}
      </body>
    </html>
  );
}
