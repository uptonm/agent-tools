import { type MonitorStatus, summarizeLatency } from "./beats";
import { type Board, freshnessOf } from "./board";
import { pickOne } from "./pick-one";

/** Every monitor once, with its latest check. */
function monitorsOf({ groups, beats, uptime }: Board) {
  const monitors = groups.flatMap((group) => group.monitors);
  const unique = new Map(monitors.map((monitor) => [monitor.id, monitor]));
  return [...unique.values()].map((monitor) => {
    const latest = beats.get(monitor.id)?.at(-1);
    return {
      ...monitor,
      status: latest?.status ?? null,
      latencyMs: latest?.latencyMs ?? null,
      lastBeatAt: latest?.at ?? null,
      uptime24hPct: uptime.get(monitor.id) ?? null,
    };
  });
}

export const findMonitor = (board: Board, ref: string) =>
  pickOne(
    "monitor",
    monitorsOf(board),
    ref,
    ({ id, group }) => `${id} in ${group}`,
  );

export function listMonitors(board: Board, status?: MonitorStatus) {
  const monitors = monitorsOf(board);
  return {
    monitors: status
      ? monitors.filter((monitor) => monitor.status === status)
      : monitors,
    freshness: freshnessOf(board),
  };
}

export function getMonitor(board: Board, ref: string) {
  const monitor = findMonitor(board, ref);
  const beats = board.beats.get(monitor.id) ?? [];
  return {
    ...monitor,
    latency: summarizeLatency(beats),
    beats: {
      returned: beats.length,
      oldestAt: beats.at(0)?.at ?? null,
      newestAt: beats.at(-1)?.at ?? null,
    },
    freshness: freshnessOf(board),
  };
}

/** The first of these that any monitor is in. */
const WORST_FIRST = ["down", "pending", "maintenance", "up"] as const;

export function summarize(board: Board) {
  const monitors = monitorsOf(board);
  const counts = {
    total: monitors.length,
    up: 0,
    down: 0,
    pending: 0,
    maintenance: 0,
    unknown: 0,
  };
  for (const { status } of monitors) counts[status ?? "unknown"] += 1;
  const latest = monitors.flatMap(({ id }) => {
    const beat = board.beats.get(id)?.at(-1);
    return beat?.status ? [beat] : [];
  });
  return {
    monitors: counts,
    worst: WORST_FIRST.find((status) => counts[status] > 0) ?? null,
    avgLatencyMs: summarizeLatency(latest).avgMs,
    freshness: freshnessOf(board),
  };
}
