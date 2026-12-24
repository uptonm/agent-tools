import { cache } from "react";
import { findHomeBox } from "../db/home-box";
import { ask } from "./send";

/** Asks the home box how it's doing, once for each page. Undefined before it's set up. */
export const readHomeBox = cache(async (userId: string) => {
  const box = await findHomeBox(userId);
  if (!box) return undefined;
  const sent = box.machine.revokedAt
    ? ({ problem: "revoked" } as const)
    : await ask(box, { kind: "hello" });
  return {
    box,
    sent,
    isOnline: "reply" in sent,
    /** The setup was just now. Any other problem isn't solved by waiting. */
    isStarting:
      box.isOurTunnel &&
      !box.lastSeenAt &&
      "problem" in sent &&
      (sent.problem === "tunnel" || sent.problem === "no-answer"),
  };
});

export type HomeBoxState = NonNullable<Awaited<ReturnType<typeof readHomeBox>>>;
