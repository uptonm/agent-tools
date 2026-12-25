import type { ReactNode } from "react";
import { requireOwner } from "../auth/clerk";
import { readPause } from "../db/pause";
import { countWaiting } from "../inbox/count";
import { countCantMove } from "../work/count";
import { Shell } from "./shell";

/** How many things need the owner. */
async function readWaiting(): Promise<number> {
  return countWaiting(await requireOwner());
}

/** How many tasks can't move on their own, or undefined when there's no number. */
async function readCantMove(): Promise<number | undefined> {
  return countCantMove(await requireOwner());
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
      cantMove={readCantMove()}
      isPaused={readIsPaused()}
      hasNotifications={hasNotifications}
    >
      {children}
    </Shell>
  );
}
