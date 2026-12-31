"use client";

import { useEffect } from "react";
import { checkPaymentAction } from "@/app/(site)/bookings/actions";

/** Keeps asking about an open payment while its booking is on screen. */
export function PaymentWatcher({ bookingId }: { bookingId: string }) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    async function check() {
      // A dropped connection shouldn't stop later checks.
      await checkPaymentAction(bookingId).catch(() => {});
      if (!stopped) timer = setTimeout(check, 4000);
    }
    check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [bookingId]);
  return null;
}
