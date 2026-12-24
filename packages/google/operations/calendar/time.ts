const DAY_MS = 86_400_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** How far a time zone's clocks are ahead of UTC at a moment. */
function offsetAt(moment: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(moment);
  const read = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);
  const wall = Date.UTC(
    read("year"),
    read("month") - 1,
    read("day"),
    read("hour"),
    read("minute"),
    read("second"),
  );
  return wall - moment;
}

/**
 * The moment a day starts in a time zone, `daysLater` days after `date`. Where
 * the clocks change around midnight, there may be no midnight, or two.
 */
export function startOfDay(
  date: string,
  timeZone: string,
  daysLater = 0,
): string {
  const midnight = Date.parse(`${date}T00:00:00Z`) + daysLater * DAY_MS;
  // Midnight by the clocks of the day before, and by those of the day after.
  const before = midnight - offsetAt(midnight - DAY_MS, timeZone);
  const after = midnight - offsetAt(midnight + DAY_MS, timeZone);
  const first = Math.min(before, after);
  const isThatDay = first + offsetAt(first, timeZone) >= midnight;
  return new Date(isThatDay ? first : Math.max(before, after)).toISOString();
}

export const isDate = (value: string) => DATE.test(value);

export function daysAfter(moment: Date, days: number): string {
  return new Date(moment.getTime() + days * DAY_MS).toISOString();
}

/** Google ends an all-day event on the day after it. This is its real last day. */
export function lastDay(endDate: string): string {
  const end = Date.parse(`${endDate}T00:00:00Z`);
  return new Date(end - DAY_MS).toISOString().slice(0, 10);
}

/** What the clocks in a time zone show at a moment: 2026-07-17T09:00:00. */
export const clockAt = (moment: number, timeZone: string): string =>
  new Date(moment + offsetAt(moment, timeZone)).toISOString().slice(0, 19);

/**
 * The moment of a time. One without an offset is what the clocks in `timeZone`
 * show. Where they show it twice, that's the first one. Where they skip it,
 * it's as much later as they skip.
 */
export function momentOf(time: string, timeZone: string): number {
  if (/(Z|[+-]\d{2}:\d{2})$/.test(time)) return Date.parse(time);
  const wall = Date.parse(`${time}Z`);
  const [first = wall, second = wall] = [wall - DAY_MS, wall + DAY_MS]
    .map((nearby) => wall - offsetAt(nearby, timeZone))
    .sort((a, b) => a - b);
  const isShown = (moment: number) =>
    moment + offsetAt(moment, timeZone) === wall;
  return isShown(first) ? first : second;
}

/** The day after a date. Google ends an all-day event there. */
export const dayAfter = (date: string): string =>
  daysAfter(new Date(`${date}T00:00:00Z`), 1).slice(0, 10);
