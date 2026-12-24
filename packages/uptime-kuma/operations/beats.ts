import { z } from "zod";
import { optionalDate, optionalNumber, optionalText } from "./fields";

/** Indexed by the number Kuma stores. */
export const MONITOR_STATUSES = [
  "down",
  "up",
  "pending",
  "maintenance",
] as const;
export type MonitorStatus = (typeof MONITOR_STATUSES)[number];

/** One check of one monitor. Only a signed-in read says why it failed. */
export const beatSchema = z
  .object({
    status: optionalNumber,
    time: optionalDate,
    ping: optionalNumber,
    msg: optionalText,
  })
  .transform(({ status, time, ping, msg }) => ({
    status: MONITOR_STATUSES[status ?? -1] ?? null,
    at: time,
    latencyMs: ping,
    msg,
  }));

export type Beat = z.output<typeof beatSchema>;

export function summarizeLatency(beats: readonly Beat[]) {
  const pings = beats
    .map(({ latencyMs }) => latencyMs)
    .filter((ping) => ping !== null);
  if (pings.length === 0) {
    return { samples: 0, avgMs: null, minMs: null, maxMs: null };
  }
  const sum = pings.reduce((total, ping) => total + ping, 0);
  return {
    samples: pings.length,
    avgMs: Math.round((sum / pings.length) * 10) / 10,
    minMs: Math.min(...pings),
    maxMs: Math.max(...pings),
  };
}
