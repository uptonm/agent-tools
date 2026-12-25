import { setTimeout as sleep } from "node:timers/promises";
import { ToolError } from "@agent-tools/internal";
import type { Problem } from "../db/decisions";
import { traceOf } from "../server/trace";
import { NotAgain, NotNow } from "./kind";

/** What a kind does can hang or fail. This is how long it may take, and what the owner reads then. */

interface Patience {
  readonly ms: number;
  /** What the owner reads when it takes longer. */
  readonly problem: string;
}

/** For a kind to do something. Nothing else may wait for a service that hangs. */
export const TO_DO: Patience = {
  ms: 30_000,
  problem: "It took too long. It may still work, or have worked already.",
};
/** And to show something. The whole page waits for that, with what agents wait for. */
export const TO_SHOW: Patience = { ms: 5_000, problem: "It took too long." };

/** Its message is one of the two above. */
class TookTooLong extends Error {}

/** Gives up on what takes too long. Whatever was started goes on, and nobody waits for it. */
export async function inTime<T>(
  work: Promise<T>,
  { ms, problem }: Patience,
): Promise<T> {
  const isDone = new AbortController();
  const tooLong = sleep(ms, undefined, {
    ref: false,
    signal: isDone.signal,
  }).then(() => {
    throw new TookTooLong(problem);
  });
  try {
    return await Promise.race([work, tooLong]);
  } finally {
    isDone.abort();
    // It ends with an error then, and nobody waits for that any more.
    tooLong.catch(() => {});
  }
}

/**
 * This version can't do it any more, such as after an older one is back. It
 * doesn't help to try that every few hours. But a newer version may be able to,
 * so it isn't final.
 */
export class NotInThisVersion extends NotAgain {
  constructor() {
    super("Agent Tools can't do this any more.", "ours");
  }
}

/** What the owner may read about an error, and in whose words. The rest is only for the server's log. */
export function problemOf(error: unknown, what: string): Problem {
  if (error instanceof TookTooLong || error instanceof NotNow) {
    return ours(error.message);
  }
  if (error instanceof NotAgain) {
    return {
      text: error.message,
      isOurs: error.whose === "ours",
      isFinal: !(error instanceof NotInThisVersion),
    };
  }
  // It can have what a service answered in it.
  if (error instanceof ToolError) return { text: error.message, isOurs: false };
  console.error(`${what} failed: ${traceOf(error)}`);
  return ours("Something went wrong in Agent Tools.");
}

export const ours = (text: string): Problem => ({ text, isOurs: true });
