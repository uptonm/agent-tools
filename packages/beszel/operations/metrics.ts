import type { BeszelClient } from "../client";
import { listSamples, type Window } from "./history";
import { systemStatsSchema } from "./system-stats";
import { findSystem } from "./systems";

export async function getMetrics(
  client: BeszelClient,
  systemRef: string,
  window: Window,
) {
  const system = await findSystem(client, systemRef);
  const { samples, truncated } = await listSamples(
    client,
    "system_stats",
    systemStatsSchema,
    system.id,
    window,
  );
  return {
    system,
    interval: window.interval,
    since: window.since.toISOString(),
    truncated,
    points: samples.map(({ collectedAt, ...metrics }) => ({
      timestamp: collectedAt,
      ...metrics,
    })),
  };
}
