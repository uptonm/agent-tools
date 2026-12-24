"use client";

import { useEffect, useState } from "react";
import { SubmitButton } from "../../../design/submit-button";

const EVERY_MS = 5_000;
/** Ten minutes. A forgotten tab shouldn't keep the database awake. */
const TRIES = 120;

/** Looks again. While something is about to happen, it also presses itself every few seconds. */
export function CheckButton({
  check,
  isWaiting,
}: {
  check(): Promise<void>;
  isWaiting: boolean;
}) {
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!isWaiting || tries === TRIES) return;
    const timer = setTimeout(async () => {
      try {
        if (!document.hidden) await check();
      } catch {
        // No connection, perhaps. The next try is soon.
      }
      setTries(tries + 1);
    }, EVERY_MS);
    return () => clearTimeout(timer);
  }, [check, isWaiting, tries]);
  return (
    <form action={check}>
      <SubmitButton icon="refresh" working="Checking…">
        Check now
      </SubmitButton>
    </form>
  );
}
