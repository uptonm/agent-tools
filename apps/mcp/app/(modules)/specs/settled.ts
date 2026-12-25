import { useEffect, useState } from "react";

/** Long enough for a thumb that was already on its way. */
const SETTLE_MS = 1_000;

/** False for a moment after the page has something else on it, so that nobody accepts what they haven't seen. */
export function useIsSettled(shown: string): boolean {
  const [settled, setSettled] = useState(shown);
  useEffect(() => {
    if (settled === shown) return;
    const timer = setTimeout(() => setSettled(shown), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [settled, shown]);
  return settled === shown;
}
