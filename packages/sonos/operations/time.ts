const UNITS: Record<string, number> = { s: 1, m: 60, h: 3600 };

/** Seconds in `90`, `90s`, `5m`, `1h`, `1:30` or `1:02:03`. Undefined for anything else. */
export function parseTime(text: string): number | undefined {
  const time = text.trim().toLowerCase();
  const [, amount, unit = "s"] = time.match(/^(\d+)([smh])?$/) ?? [];
  if (amount) return Number(amount) * (UNITS[unit] ?? 1);

  const [, hours = 0, minutes, seconds] =
    time.match(/^(?:(\d+):)?([0-5]?\d):([0-5]?\d)$/) ?? [];
  if (minutes === undefined) return undefined;
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}

const twoDigits = (number: number) => String(number).padStart(2, "0");

/** As Sonos writes it: `1:02:03`. */
export const formatTime = (seconds: number) =>
  [
    Math.floor(seconds / 3600),
    twoDigits(Math.floor(seconds / 60) % 60),
    twoDigits(seconds % 60),
  ].join(":");
