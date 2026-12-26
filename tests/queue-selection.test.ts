import { expect, test } from "bun:test";
import { DEFAULT_POOLS } from "../apps/mcp/queue/pools";
import {
  pickModel,
  remainingUsage,
  type SelectionInputs,
} from "../apps/mcp/queue/selection";
import { ASTRA, NEON, OPUS, SOL, SONNET } from "./pretend-workers";

const now = new Date("2026-01-01T12:00:00Z");
const tomorrow = "2026-01-02T12:00:00Z";
const month = "2026-01-31T12:00:00Z";
const available = [SONNET, SOL, NEON, OPUS, ASTRA].map((id) => ({
  id,
  name: id,
  provider: id.split("/")[0] ?? "",
  efforts: ["medium", "high"],
}));
const inputs: SelectionInputs = { available, out: new Map(), usage: [], now };

test("displayed usage is the tightest active limit for each provider", () => {
  const usage = [
    {
      provider: "claudeAgent",
      windows: [
        { remainingPercent: 0, resetsAt: now.toISOString() },
        { remainingPercent: 65, resetsAt: tomorrow },
        { remainingPercent: 35, resetsAt: month },
      ],
    },
    { provider: "anthropic", windows: [{ remainingPercent: 40 }] },
    { provider: "cursor", windows: [{ remainingPercent: 0 }] },
    { provider: "antigravity", windows: [] },
  ];
  expect(remainingUsage({ usage, now })).toEqual(
    new Map([
      ["claude", 35],
      ["cursor", 0],
    ]),
  );
});

test("headroom uses remaining percent per day to reset, then the saved order", () => {
  const pick = (percent: number) =>
    pickModel({
      pool: "Standard",
      members: DEFAULT_POOLS.Standard,
      inputs: {
        ...inputs,
        usage: [
          {
            provider: "claudeAgent",
            windows: [{ remainingPercent: 90, resetsAt: month }],
          },
          {
            provider: "codex",
            windows: [{ remainingPercent: percent, resetsAt: tomorrow }],
          },
        ],
      },
    }).choice;
  expect(pick(40)).toMatchObject({ model: SOL, reason: "headroom" });
  expect(pick(3)).toMatchObject({ model: SONNET, reason: "headroom" });
});

test("Claude's reserve applies to Standard and Routine, and leaves it usable for Hard and Sensitive", () => {
  const quota = {
    ...inputs,
    usage: [
      {
        provider: "claudeAgent",
        windows: [{ remainingPercent: 15, resetsAt: tomorrow }],
      },
    ],
  };
  const standard = pickModel({
    pool: "Standard",
    members: DEFAULT_POOLS.Standard,
    inputs: quota,
  });
  const routine = pickModel({
    pool: "Routine",
    members: DEFAULT_POOLS.Routine,
    inputs: quota,
    author: NEON,
  });
  const hard = pickModel({
    pool: "Hard",
    members: DEFAULT_POOLS.Hard,
    inputs: quota,
  });
  const sensitive = pickModel({
    pool: "Sensitive",
    members: DEFAULT_POOLS.Sensitive,
    inputs: quota,
    author: ASTRA,
  });
  expect([standard.choice?.model, routine.choice?.model]).toEqual([SOL, SOL]);
  expect([hard.choice?.model, sensitive.choice?.model]).toEqual([OPUS, OPUS]);
});

test("Sensitive review skips the builder's family and models below the frontier tier", () => {
  const result = pickModel({
    pool: "Sensitive",
    members: [
      { model: OPUS, effort: "high" },
      { model: SOL, effort: "high" },
      { model: ASTRA, effort: "high" },
    ],
    inputs,
    author: SONNET,
  });
  expect(result.choice?.model).toBe(ASTRA);
});
