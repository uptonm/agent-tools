import type { ReactNode } from "react";
import { readPause } from "../db/pause";
import { countWaiting } from "../inbox/count";
import { Shell } from "./shell";

/** What stays around every page. The page doesn't wait for what it looks up. */
export function Frame({
  userId,
  hasNotifications,
  children,
}: {
  userId: string;
  /** Whether this site sends any. */
  hasNotifications: boolean;
  children: ReactNode;
}) {
  return (
    <Shell
      waiting={countWaiting(userId)}
      isPaused={readPause(userId).then((since) => since !== undefined)}
      hasNotifications={hasNotifications}
    >
      {children}
    </Shell>
  );
}
