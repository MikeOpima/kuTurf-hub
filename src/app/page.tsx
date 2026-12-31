import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-3 px-6 py-16">
      <h1 className="text-3xl font-semibold">KuTurf Hub</h1>
      <p>Football pitch booking for Uganda. Booking opens soon.</p>
      <p>
        <Link href="/sign-in" className="link">Sign in to manage a turf</Link>
      </p>
    </main>
  );
}
