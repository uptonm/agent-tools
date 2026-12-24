import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { BeszelClient } from "../client";
import { bandwidth, optionalDate, optionalNumber } from "./fields";
import { listSamples, type Window } from "./history";
import { findSystem } from "./systems";

const MB_IN_BYTES = 1024 * 1024;
const NAMES_SHOWN = 20;

const toBytes = (megabytes: number | null) =>
  megabytes === null ? null : megabytes * MB_IN_BYTES;

/** Agents before 0.18.3 report ns and nr, in MB/s, instead of b. */
const containerSampleSchema = z
  .object({
    n: z.string().min(1),
    c: optionalNumber,
    m: optionalNumber,
    b: bandwidth,
    ns: optionalNumber,
    nr: optionalNumber,
  })
  .transform(({ n, c, m, b, ns, nr }) => ({
    name: n,
    cpuPct: c,
    memoryMb: m,
    netSentBytesPerSec: b ? b[0] : toBytes(ns),
    netRecvBytesPerSec: b ? b[1] : toBytes(nr),
  }));

/** One sample covers every container that was running. */
const containerStatsSchema = z.object({
  created: optionalDate,
  stats: z.array(containerSampleSchema),
});

/** Samples carry names but no ids. The exact name wins over the same name in another case. */
function findName(names: string[], wanted: string): string {
  if (names.includes(wanted)) return wanted;
  const matches = names.filter(
    (name) => name.toLowerCase() === wanted.toLowerCase(),
  );
  const [match] = matches;
  if (match && matches.length === 1) return match;
  if (match) {
    throw new ToolError(
      "ambiguous",
      `Several containers match "${wanted}": ${matches.join(", ")}. Use the exact name.`,
    );
  }
  const seen = names.slice(0, NAMES_SHOWN).join(", ");
  const more = names.length > NAMES_SHOWN ? ", and more" : "";
  throw new ToolError(
    "not_found",
    `No container called "${wanted}" ran in this window. These did: ${seen}${more}.`,
  );
}

export async function getContainerMetrics(
  client: BeszelClient,
  systemRef: string,
  containerRef: string,
  window: Window,
) {
  const system = await findSystem(client, systemRef);
  const { samples, truncated } = await listSamples(
    client,
    "container_stats",
    containerStatsSchema,
    system.id,
    window,
  );
  const result = {
    system,
    interval: window.interval,
    since: window.since.toISOString(),
    truncated,
  };
  const wanted = containerRef.trim();
  if (samples.length === 0) {
    const note = `${system.name} has no container samples in this window.`;
    return { ...result, container: wanted, points: [], note };
  }

  const names = new Set(
    samples.flatMap(({ stats }) => stats.map(({ name }) => name)),
  );
  const container = findName([...names].sort(), wanted);
  // A sample without the container is one where it wasn't running.
  const points = samples.flatMap(({ created, stats }) =>
    stats
      .filter(({ name }) => name === container)
      .slice(0, 1)
      .map(({ name, ...metrics }) => ({ timestamp: created, ...metrics })),
  );
  return { ...result, container, points };
}
