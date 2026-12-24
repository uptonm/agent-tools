import { cache, Suspense } from "react";
import { requireOwner } from "../auth/clerk";
import { countWaiting } from "../db/approvals";
import { Count } from "../design/count";
import { COUNTED, type Module } from "./modules";

/** Once for each page, though the sidebar and the tab bar both show it. */
const read = cache(async () => countWaiting(await requireOwner()));

async function Waiting() {
  return <Count value={await read()} what="waiting" />;
}

/** How many requests wait for the owner, next to Approvals. The page doesn't wait for it. */
export function WaitingCount({ module }: { module: Module }) {
  if (module !== COUNTED) return null;
  return (
    <Suspense>
      <Waiting />
    </Suspense>
  );
}
