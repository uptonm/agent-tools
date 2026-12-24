const MINUTE_MS = 60_000;
const UNITS = [
  { name: "day", minutes: 24 * 60 },
  { name: "hour", minutes: 60 },
  { name: "minute", minutes: 1 },
];

/** "8 minutes", "3 hours". Whole ones, rounded down, and at least a minute. */
export function lengthOf(milliseconds: number): string {
  const minutes = Math.max(1, Math.floor(milliseconds / MINUTE_MS));
  const unit = UNITS.find((each) => minutes >= each.minutes);
  const count = Math.floor(minutes / (unit?.minutes ?? 1));
  return `${count} ${unit?.name}${count === 1 ? "" : "s"}`;
}

/** "Just now", "8 min ago", "3h ago". For next to a name, where a sentence is too long. */
export function ago(date: Date): string {
  const passed = Date.now() - date.getTime();
  if (passed < MINUTE_MS) return "Just now";
  const [count, unit = ""] = lengthOf(passed).split(" ");
  return unit.startsWith("minute")
    ? `${count} min ago`
    : `${count}${unit.charAt(0)} ago`;
}

/** "Dec 24, 2026". */
export const dayOf = (date: Date, timeZone = "UTC"): string =>
  date.toLocaleDateString("en-US", { dateStyle: "medium", timeZone });

/** "0.6 s", and "12 ms" where that would be "0.0 s". */
export const durationOf = (milliseconds: number): string =>
  milliseconds < 50
    ? `${milliseconds} ms`
    : `${(milliseconds / 1000).toFixed(1)} s`;
