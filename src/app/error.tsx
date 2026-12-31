"use client";

import { EntryPanel } from "@/components/entry-panel";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <EntryPanel>
      <h1 className="title">Something went wrong on our side</h1>
      <p>Nothing you did caused this. Try again in a minute.</p>
      <button type="button" className="button" onClick={() => retry()}>Try again</button>
    </EntryPanel>
  );
}
