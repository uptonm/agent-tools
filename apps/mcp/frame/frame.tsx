import type { ReactNode } from "react";
import { requireOwner } from "../auth/clerk";
import { countWaiting } from "../db/approvals";
import { Shell } from "./shell";

/** How many requests wait for the owner. */
async function readWaiting(): Promise<number> {
  return countWaiting(await requireOwner());
}

/** What stays around every page. It doesn't wait for the count. */
export function Frame({ children }: { children: ReactNode }) {
  return <Shell waiting={readWaiting()}>{children}</Shell>;
}
