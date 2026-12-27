import { expect, test } from "bun:test";
import {
  type Entry,
  groupDay,
  totalsOf,
  viewCounts,
} from "../apps/mcp/app/(modules)/activity/ledger";
import { views } from "../apps/mcp/app/(modules)/activity/selection";

let made = 0;
function entry(
  outcome: Entry["outcome"],
  {
    read = false,
    approvalId = null as string | null,
    errorCode = null as string | null,
  } = {},
) {
  const createdAt = new Date(Date.UTC(2026, 0, 1) - ++made * 1000);
  return {
    outcome,
    read,
    actor: "agent",
    call: {
      id: String(made),
      tool: read ? "invented_get_thing" : "invented_change_thing",
      approvalId,
      approval: null,
      errorCode,
      input: {},
      createdAt,
    },
  } as unknown as Entry;
}

const asked = { approvalId: "a", errorCode: "approval_required" };
// One request that was sent twice, a run that failed, and three reads.
const entries = [
  entry("waiting", asked),
  entry("waiting", asked),
  entry("failed", { errorCode: "upstream" }),
  entry("done", { read: true }),
  entry("done", { read: true }),
  entry("done", { read: true }),
];

test("Each Activity tab counts the rows that it opens", () => {
  const counts = viewCounts(entries);
  expect(counts).toEqual({
    all: 6,
    writes: 3,
    approvals: 2,
    failed: 1,
    open: 0,
  });
  for (const { id } of views)
    expect(counts[id]).toBeLessThanOrEqual(counts.all);
});

test("The Activity summary, its exceptions and its ledger are of the same calls", () => {
  const totals = totalsOf(entries);
  expect(totals.reads + totals.writes).toBe(entries.length);
  expect(groupDay(entries).flat()).toHaveLength(entries.length);
  // A request that waits is one exception, however often the agent sent it.
  expect([totals.waiting, totals.failed, totals.requests]).toEqual([1, 1, 1]);
  expect(totals.attention).toHaveLength(
    totals.waiting + totals.failed + totals.open,
  );
});
