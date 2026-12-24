import type { GoogleClient } from "../../client";
import { getPrimaryCalendar } from "./calendars";
import { isDate, startOfDay } from "./time";

/**
 * Turns dates into moments, in the time zone of the account's main calendar.
 * With `includesLastDay`, a range up to a date covers that whole day.
 */
export async function resolveRange<
  Range extends { from?: string; to?: string },
>(
  client: GoogleClient,
  range: Range,
  { includesLastDay }: { includesLastDay: boolean },
): Promise<Range> {
  const { from, to } = range;
  const hasDate = (from && isDate(from)) || (to && isDate(to));
  if (!hasDate) return range;

  const { timeZone = "UTC" } = await getPrimaryCalendar(client);
  const resolve = (bound: string, daysLater: number) =>
    isDate(bound) ? startOfDay(bound, timeZone, daysLater) : bound;
  return {
    ...range,
    ...(from && { from: resolve(from, 0) }),
    ...(to && { to: resolve(to, includesLastDay ? 1 : 0) }),
  };
}
