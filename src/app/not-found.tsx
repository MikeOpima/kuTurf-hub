import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-3 px-6 py-16">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p>It doesn&apos;t exist, or your account can&apos;t open it.</p>
      <p><Link href="/admin" className="link">Go to your turfs</Link></p>
    </main>
  );
}
