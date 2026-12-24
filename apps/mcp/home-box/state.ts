import { cache } from "react";
import { findHomeBox } from "../db/home-box";
import { ask } from "./send";

/** `serve` asks for its tunnel every 15 seconds, and opens it within one or two minutes. */
const IN_TOUCH_MS = 3 * 60_000;

/** Asks the home box how it's doing, once for each page. Undefined before it's set up. */
export const readHomeBox = cache(async (userId: string) => {
  const box = await findHomeBox(userId);
  if (!box) return undefined;
  const sent = box.machine.revokedAt
    ? ({ problem: "revoked" } as const)
    : await ask(box, { kind: "hello" });
  const wasNeverOpen =
    box.isOurTunnel &&
    !box.lastSeenAt &&
    "problem" in sent &&
    (sent.problem === "tunnel" || sent.problem === "no-answer");
  const seenAt = box.machine.lastSeenAt?.getTime() ?? 0;
  const isInTouch = Date.now() - seenAt < IN_TOUCH_MS;
  return {
    box,
    sent,
    isOnline: "reply" in sent,
    /** The setup was just now. Any other problem isn't solved by waiting. */
    isStarting: wasNeverOpen && isInTouch,
    /** Everything is there on Cloudflare, but `serve` doesn't run on the machine, or can't open the tunnel. */
    isUnfinished: wasNeverOpen && !isInTouch,
  };
});

export type HomeBoxState = NonNullable<Awaited<ReturnType<typeof readHomeBox>>>;
