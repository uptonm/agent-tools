"use client";

import { InlineAlert } from "@agent-tools/design-kit";
import { useEffect, useState } from "react";

/** When the owner returns to this page without following the provider's callback. */
export function PendingSignIn({
  label,
  remainingMs,
}: {
  label: string;
  remainingMs: number;
}) {
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), remainingMs);
    return () => clearTimeout(timer);
  }, [remainingMs]);
  return expired ? (
    <InlineAlert tone="danger">
      {label} did not return before the sign-in expired. Press Connect again.
    </InlineAlert>
  ) : (
    <InlineAlert tone="info">
      {label} has not returned to Agent Tools yet. If the sign-in page stopped
      responding, press Connect again.
    </InlineAlert>
  );
}
