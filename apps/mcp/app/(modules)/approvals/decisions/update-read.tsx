"use client";

import { Button, StatusIndicator } from "@agent-tools/design-kit";
import { useSyncExternalStore } from "react";

const CHANGED = "approvals-update-read";
const seen = new Set<string>();

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function wasRead(key: string) {
  try {
    return seen.has(key) || window.localStorage.getItem(key) === "1";
  } catch {
    return seen.has(key);
  }
}

export function UpdateRead({ id, row = false }: { id: string; row?: boolean }) {
  const key = `approvals:update:${id}`;
  const read = useSyncExternalStore(
    subscribe,
    () => wasRead(key),
    () => false,
  );
  if (read) return <StatusIndicator tone="success">Read</StatusIndicator>;
  if (row) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      icon="check"
      onClick={() => {
        seen.add(key);
        try {
          window.localStorage.setItem(key, "1");
        } catch {
          // The mark stays visible for this visit if storage is unavailable.
        }
        window.dispatchEvent(new Event(CHANGED));
      }}
    >
      Mark as read
    </Button>
  );
}
