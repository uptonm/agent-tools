import { HEALTH_GAP_MS, HEALTH_WINDOW_MS } from "../db/home-box-health";
import type { HomeBoxObservation } from "../db/schema/home-box";

type State = "online" | "offline" | "unknown";
interface Period {
  from: number;
  to: number;
  state: State;
}

/** A check describes the connection until the next check, up to one missed check. */
export function availability(
  observations: readonly HomeBoxObservation[],
  now: number,
) {
  const start = now - HEALTH_WINDOW_MS;
  const periods: Period[] = [];
  let cursor = start;
  const append = (to: number, state: State) => {
    if (to <= cursor) return;
    const last = periods.at(-1);
    if (last?.state === state) last.to = to;
    else periods.push({ from: cursor, to, state });
    cursor = to;
  };

  for (const [index, item] of observations.entries()) {
    const next = observations[index + 1];
    if (item.at > now) break;
    const end = Math.min(now, next?.at ?? now, item.at + HEALTH_GAP_MS);
    if (end <= start) continue;
    append(item.at, "unknown");
    append(end, item.online ? "online" : "offline");
  }
  append(now, "unknown");

  const totals = { online: 0, offline: 0, unknown: 0 };
  for (const { from, to, state } of periods) totals[state] += to - from;
  const observed = totals.online + totals.offline;
  const uptime = observed ? (100 * totals.online) / observed : null;

  const events = observations
    .flatMap((item, index) => {
      if (item.at < start || item.at > now || item.since !== item.at) return [];
      const previous = observations[index - 1];
      if (item.online && (!previous || previous.online)) return [];
      const offlineFor =
        previous && item.online && item.at - previous.at <= HEALTH_GAP_MS
          ? item.at - previous.since
          : null;
      return [{ at: item.at, online: item.online, offlineFor }];
    })
    .reverse();

  return { start, periods, totals, uptime, events };
}

export type Availability = ReturnType<typeof availability>;
