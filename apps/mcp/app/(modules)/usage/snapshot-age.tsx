"use client";

import { type ReactNode, useEffect, useState } from "react";

/** The server gives us remaining time, so the owner's device clock needn't
 * agree with the usage source. Catch up when the device wakes. */
export function SnapshotAge({
  remaining,
  children,
}: {
  remaining: number;
  children: ReactNode;
}) {
  const [expired, setExpired] = useState(remaining <= 0);
  useEffect(() => {
    const deadline = performance.now() + remaining;
    const check = () => setExpired(performance.now() >= deadline);
    check();
    if (remaining <= 0) return;
    const timer = setTimeout(check, remaining);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
    };
  }, [remaining]);
  return expired ? children : null;
}
