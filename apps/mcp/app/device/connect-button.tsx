"use client";

import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";

/** Longer than a double tap. */
const PAUSE_MS = 600;

/**
 * Can't be pressed at once. The button before it, "It matches", is in nearly
 * the same place, and a double tap there would connect a machine unread.
 */
export function ConnectButton() {
  const [isReady, setIsReady] = useState(false);
  const { pending } = useFormStatus();
  useEffect(() => {
    const timer = setTimeout(() => setIsReady(true), PAUSE_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <button
      type="submit"
      name="answer"
      value="connected"
      disabled={!isReady || pending}
    >
      Connect
    </button>
  );
}
