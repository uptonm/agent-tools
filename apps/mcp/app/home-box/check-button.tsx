"use client";

import { useEffect, useState } from "react";

const EVERY_MS = 5_000;
/** Ten minutes. A forgotten tab shouldn't keep the database awake. */
const TRIES = 120;

/** Presses itself every few seconds, so the page moves on by itself. */
export function CheckButton({ check }: { check(): Promise<void> }) {
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (tries === TRIES) return;
    const timer = setTimeout(async () => {
      try {
        if (!document.hidden) await check();
      } catch {
        // No connection, perhaps. The next try is soon.
      }
      setTries(tries + 1);
    }, EVERY_MS);
    return () => clearTimeout(timer);
  }, [check, tries]);
  return (
    <form action={check}>
      <button type="submit">Check now</button>{" "}
      {tries < TRIES && <small>Checks by itself every few seconds.</small>}
    </form>
  );
}
