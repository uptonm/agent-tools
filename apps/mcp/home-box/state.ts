import { cache } from "react";
import { findHomeBox } from "../db/home-box";
import { observeHomeBox, probeHomeBox } from "./health";

/** `serve` asks for its tunnel every 15 seconds, and opens it within one or two minutes. */
const IN_TOUCH_MS = 3 * 60_000;

/** Asks the home box how it's doing, once for each page. Undefined before it's set up. */
export const readHomeBox = cache(loadHomeBox);

export async function loadHomeBox(userId: string, record = true) {
  const box = await findHomeBox(userId);
  if (!box) return undefined;
  const observation = record
    ? await observeHomeBox(userId, box)
    : { ...(await probeHomeBox(box)), health: box.health };
  const { sent } = observation;
  const wasNeverOpen =
    box.isOurTunnel &&
    !box.lastSeenAt &&
    "problem" in sent &&
    (sent.problem === "tunnel" || sent.problem === "no-answer");
  const seenAt = box.machine.lastSeenAt?.getTime() ?? 0;
  const isInTouch = Date.now() - seenAt < IN_TOUCH_MS;
  return {
    box,
    ...observation,
    isOnline: "reply" in sent,
    /** The setup was just now. Any other problem isn't solved by waiting. */
    isStarting: wasNeverOpen && isInTouch,
    /** Everything is there on Cloudflare, but `serve` doesn't run on the machine, or can't open the tunnel. */
    isUnfinished: wasNeverOpen && !isInTouch,
  };
}

export type HomeBoxState = NonNullable<Awaited<ReturnType<typeof readHomeBox>>>;
