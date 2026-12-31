"use client";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 px-4 py-12">
      <h1 className="text-2xl font-semibold">Something went wrong on our side</h1>
      <p>Nothing you did caused this. Try again in a minute.</p>
      <button type="button" className="button" onClick={() => retry()}>Try again</button>
    </main>
  );
}
