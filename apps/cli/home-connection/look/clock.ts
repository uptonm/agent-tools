import { MAX_AGE_MS, MAX_AHEAD_MS } from "../../serve/lock";
import type { Finding } from "../events";
import { trySystem } from "../system-program";

/** The hosted app says its time in whole seconds, and the answer takes a while. */
const UNSURE_MS = 1_000;

const FIX = "Turn on the time sync: sudo timedatectl set-ntp true";

/** `aheadMs` is how far this clock is ahead of the hosted app's. Undefined when it didn't say. */
export function judgeClock(
  aheadMs: number | undefined,
  isSynced: boolean,
): Pick<Finding, "state" | "text" | "fix"> {
  // `serve` refuses requests that seem to come from the future, or to be old.
  const isWrong =
    aheadMs !== undefined &&
    (aheadMs < -MAX_AHEAD_MS - UNSURE_MS || aheadMs > MAX_AGE_MS / 2);
  if (isWrong) {
    const seconds = Math.round(Math.abs(aheadMs) / 1_000);
    const side = aheadMs < 0 ? "behind" : "ahead";
    const text = `The clock is ${seconds} seconds ${side}`;
    return { state: "problem", text, fix: FIX };
  }
  if (isSynced) return { state: "ok", text: "The clock is right" };
  return { state: "note", text: "Nothing keeps the clock right", fix: FIX };
}

export async function findClock(aheadMs: number | undefined): Promise<Finding> {
  const { stdout } = await trySystem("/usr/bin/timedatectl", [
    "show",
    "--property=NTPSynchronized",
    "--value",
  ]);
  return {
    event: "found",
    about: "clock",
    ...judgeClock(aheadMs, stdout === "yes"),
  };
}
