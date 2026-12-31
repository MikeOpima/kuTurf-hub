import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "KuTurf Hub",
  description: "Book football pitches across Uganda and pay with Mobile Money.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
