const MINUTE_MS = 60_000;

/** Such as "3 hours", rounded down, but never to nothing. */
export function lengthOf(milliseconds: number): string {
  const minutes = Math.max(1, Math.floor(milliseconds / MINUTE_MS));
  const [amount, unit] =
    minutes < 60 ? [minutes, "minute"] : [Math.floor(minutes / 60), "hour"];
  return `${amount} ${unit}${amount === 1 ? "" : "s"}`;
}
