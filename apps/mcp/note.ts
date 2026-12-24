import { setTimeout as sleep } from "node:timers/promises";

/** How long the caller's answer waits for one try. */
const PATIENCE_MS = 5_000;
const BETWEEN_TRIES_MS = 500;

/** Only a code, such as Postgres's `22021`. The message holds the values that were to be saved. */
function codeOf(error: unknown): string {
  const { code, cause } = Object(error);
  if (typeof code === "string") return code;
  return cause ? codeOf(cause) : "no code";
}

async function giveUp(): Promise<never> {
  await sleep(PATIENCE_MS, undefined, { ref: false });
  throw Object.assign(new Error("It takes too long."), { code: "too slow" });
}

/**
 * Saves something about a call that has already run. It never throws, because
 * the caller would take that for a failed call and send it again. `what` goes
 * to the server's log when it can't be saved, so nothing private may be in it.
 */
export async function note(
  what: string,
  save: () => Promise<void>,
  { tries = 1 } = {},
): Promise<void> {
  for (let left = tries - 1; ; left--) {
    try {
      return await Promise.race([save(), giveUp()]);
    } catch (error) {
      if (left === 0) {
        console.error(`Not saved: ${what}. Error: ${codeOf(error)}.`);
        return;
      }
    }
    await sleep(BETWEEN_TRIES_MS);
  }
}
