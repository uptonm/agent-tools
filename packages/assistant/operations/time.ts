const UNITS = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 } as const;

/**
 * Reads a date, or a length of time counted from now: `12h`. `direction` says
 * which way it counts without a sign. Undefined when it's neither.
 */
export function parseTime(
  text: string,
  direction: "past" | "future",
): Date | undefined {
  const [, sign, amount, unit] =
    text.trim().match(/^([+-]?)(\d+)([smhd])$/) ?? [];
  if (amount && unit) {
    const isPast = sign ? sign === "-" : direction === "past";
    const length = Number(amount) * UNITS[unit as keyof typeof UNITS];
    return toDate(Date.now() + (isPast ? -length : length));
  }
  return toDate(Date.parse(text));
}

function toDate(time: number): Date | undefined {
  const date = new Date(time);
  return Number.isNaN(date.getTime()) ? undefined : date;
}
