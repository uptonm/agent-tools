import { expect, test } from "bun:test";
import { queryProfile } from "../scripts/query-profile";

const detail = {
  queryId: "17",
  callSites: ["apps/mcp/db/decisions.ts#listDecisions"],
  p50Ms: 1,
  p95Ms: 4,
  maxMs: 10,
  rowsScanned: 500,
  payloadBytes: 1000,
  seqScan: false,
  sort: true,
  repeatedWithinRequest: null,
  unbounded: "list",
  waitMs: null,
};

const fixture = {
  source: "synthetic",
  from: "2026-12-27T00:00:00Z",
  to: "2026-12-27T00:10:00Z",
  census: [
    { queryId: "17", calls: 100, totalDbMs: 300, rows: 100 },
    { queryId: "-19", calls: 2, totalDbMs: 100, rows: 800 },
  ],
  details: [
    detail,
    {
      ...detail,
      queryId: "-19",
      callSites: ["apps/mcp/db/queue.ts#listRuns"],
      p50Ms: null,
      p95Ms: null,
      maxMs: null,
      payloadBytes: null,
    },
  ],
};

test("ranks cumulative DB time independently of rows and measured payloads", () => {
  const report = queryProfile(fixture);
  expect(report.complete).toBe(true);
  expect(report.byTotalDbTime.map((row) => row.queryId)).toEqual(["17", "-19"]);
  expect(report.byTotalDbTime[0]).toMatchObject({
    callsPerMinute: 10,
    dbTimeShare: 0.75,
  });
  expect(report.byRows[0]).toEqual({ queryId: "-19", rows: 800 });
  expect(report.byPayloadBytes).toEqual([{ queryId: "17", bytes: 1000 }]);
});

test("a missing detail for an observed query shape invalidates coverage", async () => {
  const broken = { ...fixture, details: [fixture.details[1]] };
  const child = Bun.spawn(
    [process.execPath, "scripts/query-profile/index.ts"],
    {
      stdin: new Blob([JSON.stringify(broken)]),
      stdout: "pipe",
    },
  );
  const report = await new Response(child.stdout).json();
  expect(await child.exited).toBe(2);
  expect(report).toMatchObject({
    complete: false,
    missingQueryIds: ["17"],
    totalDbMs: 400,
  });
  expect(report.byTotalDbTime[0]).toMatchObject({
    dbTimeShare: 0.75,
    detail: null,
  });
});

test("refuses raw SQL and row data even when all shape IDs reconcile", () => {
  expect(() =>
    queryProfile({
      ...fixture,
      details: [{ ...detail, sql: "select 'parameter'", rows: ["row"] }],
    }),
  ).toThrow();
});
