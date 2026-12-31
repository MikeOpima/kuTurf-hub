"use client";

import { useState } from "react";

export function ShareButton({ url, text }: { url: string; text: string }) {
  const [message, setMessage] = useState("");

  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ text, url });
      } else {
        await navigator.clipboard.writeText(url);
        setMessage("Link copied.");
      }
    } catch (error) {
      // Closing the phone's share sheet isn't a failure.
      if ((error as Error).name !== "AbortError") setMessage("Couldn't share it. Copy the link above instead.");
    }
  }

  return (
    <>
      <button type="button" onClick={share} className="button">Share link</button>
      <p role="status" className="text-sm empty:hidden">{message}</p>
    </>
  );
}
