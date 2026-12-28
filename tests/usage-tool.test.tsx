import { expect, mock, test } from "bun:test";
import { ToolError } from "@agent-tools/internal";
import { renderToStaticMarkup } from "react-dom/server";
import type { Snapshot } from "../apps/mcp/usage/totals";

const snapshot: Snapshot = {
  days: 7,
  sinceDay: "2026-12-21",
  untilDay: "2026-12-27",
  readAt: "2026-12-27T12:00:00Z",
  cacheSavingsStatus: "partial",
  cacheSavingsUsd: 0.25,
  incompleteSources: 1,
  pendingAccess: 1,
  providers: [{ provider: "codex", sessions: 2 }],
  rows: [
    {
      day: "2026-12-27",
      provider: "codex",
      model: "test-model",
      records: 2,
      unpricedRecords: 1,
      costUsd: 1.25,
      cachedInputTokens: 100,
      uncachedInputTokens: 50,
      cacheCreationTokens: 25,
      outputTokens: 25,
    },
  ],
};
const plan = {
  provider: "codex",
  instanceLabel: "Instance 1",
  checkedAt: "2020-12-27T12:00:00Z",
  windows: [{ kind: "weekly", remainingPercent: 62 }],
};
let available = true;
const saved = await import("../apps/mcp/connect/saved");
await mock.module("../apps/mcp/connect/saved", () => ({
  ...saved,
  settingsOf: async () => ({ usageAddress: "127.0.0.1:4567" }),
}));
const home = await import("../apps/mcp/home-box/call");
await mock.module("../apps/mcp/home-box/call", () => ({
  ...home,
  callOnHomeBox: async () => {
    if (!available) throw new ToolError("home_box_outdated", "test update");
    return { providers: [{ ...plan, privateAccount: "private-plan-value" }] };
  },
  runOnHomeBox: async () =>
    available
      ? {
          status: "stale",
          snapshot: { ...snapshot, privateHost: "private-history-value" },
        }
      : { status: "unavailable", reason: "no-history" },
}));

const { usageTools } = await import("../apps/mcp/usage/tools");
const { Spend } = await import("../apps/mcp/app/(modules)/usage/spend");
const { PlanLimits } = await import(
  "../apps/mcp/app/(modules)/usage/plan-limits"
);
const { readPageLimits } = await import("../apps/mcp/usage/limits");

const context = {
  userId: "usage-owner",
  keys: {
    async read() {
      throw new Error("Usage is an own tool.");
    },
  },
};
const get = async (input: object) => {
  const tool = usageTools[0];
  if (!tool) throw new Error("Expected usage_get.");
  return tool.run(input, context);
};

test("Usage tool and page show the same limits, stale spend and token breakdown", async () => {
  const output = await get({ days: 7 });
  expect(output).toMatchObject({
    limits: { status: "available", plans: [{ ...plan, stale: true }] },
    spend: {
      status: "stale",
      estimatedCostUsd: 1.25,
      tokens: { processed: 200, uncachedInput: 75 },
      unpricedRecords: 1,
      sessions: 2,
      cacheSavings: { status: "partial", usd: 0.25 },
      byModel: [{ model: "test-model", estimatedCostUsd: 1.25, tokens: 200 }],
      byDay: [
        { day: "2026-12-27", estimatedCostUsd: 1.25, tokens: 200 },
        { day: "2026-12-26", estimatedCostUsd: null, tokens: null },
      ].concat(
        Array.from({ length: 5 }, (_, index) => ({
          day: `2026-12-${25 - index}`,
          estimatedCostUsd: null,
          tokens: null,
        })),
      ),
    },
  });
  expect(JSON.stringify(output)).not.toContain("private-");
  const limits = await readPageLimits(context.userId);
  expect(
    renderToStaticMarkup(
      <PlanLimits result={limits} now={Date.parse(snapshot.readAt)} />,
    ),
  ).toContain("62%");
  const html = renderToStaticMarkup(
    <Spend snapshot={snapshot} selection={{ days: 7 }} stale />,
  );
  for (const value of [
    "$1.25",
    "$0.25",
    "200",
    "Stale snapshot",
    "50.0%",
    "test-model",
  ]) {
    expect(html).toContain(value);
  }
  expect(
    await get({ days: 7, provider: "codex", model: "no-such-model" }),
  ).toMatchObject({
    spend: {
      hasScopeData: false,
      estimatedCostUsd: null,
      tokens: null,
      byDay: [],
    },
  });
  // A mismatched history range must not masquerade as 30 days of spend.
  expect(await get({ days: 30 })).toMatchObject({
    spend: { status: "unavailable", reason: "source-unavailable" },
  });
});

test("Usage distinguishes unavailable history from unavailable limits", async () => {
  available = false;
  try {
    expect(await get({ days: 7 })).toMatchObject({
      limits: { status: "update" },
      spend: { status: "unavailable", reason: "no-history" },
    });
  } finally {
    available = true;
  }
});
