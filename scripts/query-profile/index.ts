import { z } from "zod";

const count = z.number().int().nonnegative();
const duration = z.number().nonnegative();
const queryId = z.string().regex(/^(?:0|-?[1-9][0-9]{0,18})$/);
const callSite = z
  .string()
  .regex(/^apps\/mcp\/(?:[\w-]+\/)*[\w-]+\.tsx?#[\w$]+$/);
const query = z.strictObject({
  queryId,
  calls: count.positive(),
  totalDbMs: duration,
  rows: count.nullable(),
});
const detail = z.strictObject({
  queryId,
  callSites: z.array(callSite).min(1),
  p50Ms: duration.nullable(),
  p95Ms: duration.nullable(),
  maxMs: duration.nullable(),
  rowsScanned: count.nullable(),
  payloadBytes: count.nullable(),
  seqScan: z.boolean().nullable(),
  sort: z.boolean().nullable(),
  repeatedWithinRequest: count.min(2).nullable(),
  unbounded: z.enum(["list", "count", "neither"]).nullable(),
  waitMs: duration.nullable(),
});
const input = z.strictObject({
  source: z.enum(["postgres-statements", "neon-monitoring", "synthetic"]),
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  census: z.array(query).min(1),
  details: z.array(detail),
});

function index<T extends { queryId: string }>(rows: T[]) {
  const byId = new Map(rows.map((row) => [row.queryId, row]));
  if (byId.size !== rows.length) throw new Error("Duplicate query IDs.");
  return byId;
}

export function queryProfile(value: unknown) {
  const { source, from, to, census, details } = input.parse(value);
  const minutes = (Date.parse(to) - Date.parse(from)) / 60_000;
  if (minutes <= 0) throw new Error("The measurement window must be positive.");

  const censusById = index(census);
  const detailsById = index(details);
  const missing = census.filter((row) => !detailsById.has(row.queryId));
  const extra = details.filter((row) => !censusById.has(row.queryId));
  const totalDbMs = census.reduce((sum, row) => sum + row.totalDbMs, 0);
  const ranked = census.map((row) => ({
    ...row,
    callsPerMinute: row.calls / minutes,
    dbTimeShare: totalDbMs > 0 ? row.totalDbMs / totalDbMs : null,
    detail: detailsById.get(row.queryId) ?? null,
  }));
  return {
    source,
    from,
    to,
    totalDbMs,
    complete: missing.length === 0 && extra.length === 0,
    missingQueryIds: missing.map((row) => row.queryId),
    extraQueryIds: extra.map((row) => row.queryId),
    byTotalDbTime: ranked.sort((a, b) => b.totalDbMs - a.totalDbMs),
    byRows: ranked
      .flatMap(({ queryId, rows }) =>
        rows === null ? [] : [{ queryId, rows }],
      )
      .sort((a, b) => b.rows - a.rows),
    byPayloadBytes: ranked
      .flatMap(({ queryId, detail }) => {
        const bytes = detail?.payloadBytes;
        return bytes == null ? [] : [{ queryId, bytes }];
      })
      .sort((a, b) => b.bytes - a.bytes),
  };
}

if (import.meta.main) {
  try {
    const report = queryProfile(await Bun.stdin.json());
    console.log(JSON.stringify(report, null, 2));
    if (!report.complete) process.exitCode = 2;
  } catch {
    // Input might contain data that was not scrubbed. Never echo it back.
    console.error("Invalid query profile input.");
    process.exitCode = 1;
  }
}
