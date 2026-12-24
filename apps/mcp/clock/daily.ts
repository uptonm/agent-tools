import { lastRunOf } from "../db/clock";
import type { Job } from "./job";

/** When the site is used the least. All daily jobs share it, so one look does them together. */
const HOUR_UTC = 5;
const DAY_MS = 24 * 60 * 60_000;

/** The last time it was 5:00 UTC. */
function lastFiveBefore(now: Date): Date {
  const five = new Date(now);
  five.setUTCHours(HOUR_UTC, 0, 0, 0);
  return five > now ? new Date(five.getTime() - DAY_MS) : five;
}

/**
 * A job without times of its own, that runs once a day. One that was missed
 * or failed is due until it has run, and then again at the next 5:00 UTC.
 */
export function daily(name: string, run: () => Promise<unknown>): Job {
  return {
    name,
    async due(now) {
      const five = lastFiveBefore(now);
      const ranAt = await lastRunOf(name);
      return ranAt && ranAt >= five ? new Date(five.getTime() + DAY_MS) : five;
    },
    async run() {
      await run();
    },
  };
}
