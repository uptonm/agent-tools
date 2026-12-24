import type { ReactNode } from "react";
import { requireOwner } from "../auth/clerk";
import { countWaiting } from "../db/approvals";
import { readPause } from "../db/pause";
import { Shell } from "./shell";

/** How many requests wait for the owner. */
async function readWaiting(): Promise<number> {
  return countWaiting(await requireOwner());
}

async function readIsPaused(): Promise<boolean> {
  return (await readPause(await requireOwner())) !== undefined;
}

/** What stays around every page. The page doesn't wait for what it looks up. */
export function Frame({
  hasNotifications,
  children,
}: {
  /** Whether this site sends any. */
  hasNotifications: boolean;
  children: ReactNode;
}) {
  return (
    <Shell
      waiting={readWaiting()}
      isPaused={readIsPaused()}
      hasNotifications={hasNotifications}
    >
      {children}
    </Shell>
  );
}
