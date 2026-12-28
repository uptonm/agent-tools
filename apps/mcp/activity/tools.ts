import { defineTool, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { listCalls, scanCalls } from "../db/activity";
import {
  type Entry,
  ledgerOf,
  matchesView,
  totalsOf,
  viewCounts,
} from "./ledger";
import { type Outcome, verdict, views } from "./selection";
import {
  ACTIVITY_WINDOW,
  activityWindow,
  answersFor,
  matchesSelection,
} from "./window";

const cursorTime = z.iso.datetime({ precision: 6 });
const position = z
  .templateLiteral([cursorTime, "/", z.uuid()])
  .refine((value) => cursorTime.safeParse(value.split("/")[0]).success);
const listInput = z.strictObject({
  actor: z.uuid().optional().describe("Exact agent or machine ID."),
  connector: z
    .string()
    .min(1)
    .max(100)
    .optional()
    .describe("Exact service ID."),
  tool: z.string().min(1).max(200).optional().describe("Exact tool name."),
  via: z.enum(["cli", "mcp"]).optional(),
  view: z.enum(views.map(({ id }) => id)).optional(),
  outcome: z.enum(Object.keys(verdict) as Outcome[]).optional(),
  limit: z.int().min(1).max(40).default(20),
  after: position.optional().describe("Send next from the preceding page."),
});
const getInput = z.strictObject({ id: z.uuid() });
const SCAN_SIZE = 100;

function callRecord({ call, actorName, connector, outcome }: Entry) {
  return {
    id: call.id,
    href: `/activity/${call.id}`,
    agentId: call.agentId,
    machineId: call.machineId,
    actorName,
    tool: call.tool,
    connector,
    via: call.via,
    createdAt: call.createdAt.toISOString(),
    outcome,
    outcomeLabel: verdict[outcome],
    durationMs: call.errorCode === "unfinished" ? null : call.durationMs,
    approval: call.approvalId
      ? {
          id: call.approvalId,
          href: `/approvals/${call.approvalId}`,
          status: call.approval,
        }
      : null,
  };
}

async function listActivity(userId: string, input: z.output<typeof listInput>) {
  const { via, tool, limit } = input;
  const [at, id] = input.after?.split("/") ?? [];
  const [scan, page] = await Promise.all([
    scanCalls(userId, {
      via,
      tool,
      limit: SCAN_SIZE + 1,
      after: at && id ? { at, id } : undefined,
    }),
    activityWindow(userId, input),
  ]);
  const candidates = scan.slice(0, SCAN_SIZE);
  const entries = await ledgerOf(
    candidates,
    await answersFor(userId, candidates),
    page.now,
  );
  const matches = (entry: Entry) =>
    (!input.outcome || entry.outcome === input.outcome) &&
    (!tool || entry.call.tool === tool);
  const pageEntries = page.filtered.filter(matches);
  const pageMatches = pageEntries.filter((entry) =>
    matchesView(entry, input.view),
  );
  const { attention: _, ...totals } = totalsOf(pageMatches);

  const calls = [];
  let scanned = 0;
  for (const entry of entries) {
    scanned++;
    if (
      matchesSelection(entry, input) &&
      matches(entry) &&
      matchesView(entry, input.view)
    ) {
      calls.push(callRecord(entry));
      if (calls.length === limit) break;
    }
  }
  const last = scan[scanned - 1];
  const next =
    last && scanned < scan.length ? `${last.positionAt}/${last.id}` : null;

  return {
    calls,
    next,
    hasMore: next !== null,
    recentCounts: {
      windowLimit: ACTIVITY_WINDOW,
      windowSize: page.windowSize,
      matching: pageMatches.length,
      views: viewCounts(pageEntries),
      ...totals,
    },
  };
}

async function getActivity(userId: string, { id }: z.output<typeof getInput>) {
  const [call] = await listCalls(userId, { id, limit: 1 });
  if (!call) throw new ToolError("not_found", "No call with that Activity ID.");
  const [entry] = await ledgerOf(
    [call],
    await answersFor(userId, [call]),
    Date.now(),
  );
  if (!entry)
    throw new ToolError("not_found", "No call with that Activity ID.");
  return { call: callRecord(entry) };
}

const list = defineTool({
  name: "activity_list",
  description:
    "Read calls from the owner's Activity ledger newest first. Keep filters and pass next as after until next is null, even if calls is empty. Recent counts use the Activity page's latest 100 call window and chosen filters, independently of the cursor. A call record includes metadata and approval links.",
  effect: "read",
  startsOff: true,
  input: listInput,
  run: (input, { userId }) => listActivity(userId, input),
});

const get = defineTool({
  name: "activity_get",
  description: "Read one call's metadata and approval link by its Activity ID.",
  effect: "read",
  startsOff: true,
  input: getInput,
  run: (input, { userId }) => getActivity(userId, input),
});

export const activityTools = [list, get];

export function activityAnswer(
  tool: string,
  input: unknown,
  { userId }: { userId: string },
) {
  if (tool === list.name) return listActivity(userId, listInput.parse(input));
  if (tool === get.name) return getActivity(userId, getInput.parse(input));
  throw new Error(`No answer for ${tool}.`);
}
