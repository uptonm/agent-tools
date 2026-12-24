import { setTimeout as sleep } from "node:timers/promises";
import { codeOf } from "./trace";

/** How long the caller waits for one try. */
const PATIENCE_MS = 5_000;
const BETWEEN_TRIES_MS = 500;

async function giveUpAfter(patienceMs: number): Promise<never> {
  await sleep(patienceMs, undefined, { ref: false });
  throw Object.assign(new Error("It takes too long."), { code: "TOO_SLOW" });
}

/**
 * Saves something about a call. It never throws: after one that has run, the
 * caller would take that for a failed call and send it again. `what` goes
 * to the server's log when it can't be saved, so nothing private may be in it.
 */
export async function note(
  what: string,
  save: () => Promise<void>,
  { tries = 1, patienceMs = PATIENCE_MS } = {},
): Promise<void> {
  for (let left = tries - 1; ; left--) {
    try {
      return await Promise.race([save(), giveUpAfter(patienceMs)]);
    } catch (error) {
      if (left === 0) {
        console.error(`Not saved: ${what}. Error: ${codeOf(error)}.`);
        return;
      }
    }
    await sleep(BETWEEN_TRIES_MS);
  }
}
