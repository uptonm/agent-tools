import { z } from "zod";
import { bandwidth, loadAverage, optionalDate, optionalNumber } from "./fields";

/** The hub's short names, from `Stats` in its internal/entities/system/system.go. */
const statsSchema = z.object({
  cpu: z.number(),
  m: optionalNumber,
  mu: optionalNumber,
  mp: z.number(),
  s: optionalNumber,
  su: optionalNumber,
  d: optionalNumber,
  du: optionalNumber,
  dp: z.number(),
  dr: optionalNumber,
  dw: optionalNumber,
  ns: optionalNumber,
  nr: optionalNumber,
  b: bandwidth,
  la: loadAverage,
  t: z.record(z.string(), z.number()).nullable().catch(null),
  efs: z
    .record(
      z.string(),
      z
        .object({ d: optionalNumber, du: optionalNumber })
        .transform(({ d, du }) => ({ diskGb: d, diskUsedGb: du })),
    )
    .nullable()
    .catch(null),
});

/** One sample of a system's load. Sizes are in GB and rates in MB/s unless named otherwise. */
export const systemStatsSchema = z
  .object({ created: optionalDate, stats: statsSchema })
  .transform(({ created, stats }) => ({
    collectedAt: created,
    cpuPct: stats.cpu,
    memoryGb: stats.m,
    memoryUsedGb: stats.mu,
    memoryPct: stats.mp,
    swapGb: stats.s,
    swapUsedGb: stats.su,
    diskGb: stats.d,
    diskUsedGb: stats.du,
    diskPct: stats.dp,
    diskReadMbPerSec: stats.dr,
    diskWriteMbPerSec: stats.dw,
    networkSentMbPerSec: stats.ns,
    networkRecvMbPerSec: stats.nr,
    bandwidthBytesPerSec: stats.b && { sent: stats.b[0], recv: stats.b[1] },
    loadAvg: stats.la,
    temperaturesC: stats.t,
    extraFilesystems: stats.efs,
  }));
