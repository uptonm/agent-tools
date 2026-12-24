import { useEffect, useState } from "react";

const EVERY_MS = 5_000;
/** Ten minutes. A forgotten tab shouldn't keep the database awake. */
const TRIES = 120;

/** Runs `check` every few seconds while something is about to happen. Returns whether it has given up. */
export function useRepeatedCheck(
  check: () => Promise<void>,
  isWaiting: boolean,
): boolean {
  const [tries, setTries] = useState(0);
  const isOver = tries === TRIES;
  useEffect(() => {
    if (!isWaiting || isOver) return;
    const timer = setTimeout(async () => {
      try {
        if (!document.hidden) await check();
      } catch {
        // No connection, perhaps. The next try is soon.
      }
      setTries(tries + 1);
    }, EVERY_MS);
    return () => clearTimeout(timer);
  }, [check, isWaiting, isOver, tries]);
  return isOver;
}
