import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { type Tool, ToolError, type ToolResult } from "@agent-tools/internal";
import { attempt } from "../attempt";
import type { AgentCaller } from "../auth/caller";
import { findAgent } from "../db/agents";
import {
  endRequest,
  finishRequest,
  listRequests,
  readRequest,
  type SavedRequest,
  startRequest,
  tidyRequests,
} from "../db/approvals";
import { readPause } from "../db/pause";
import type { ApprovalStatus } from "../db/schema";
import { logged } from "../log-call";
import { mayCall } from "../may-call";
import { note } from "../note";
import { type FoundTool, findTool, runTool } from "../run-tool";
import { connectionVersion } from "./connection-version";
import { describeCall } from "./describe-call";

/** The one place where the owner's decisions are carried out. Whoever calls this has checked that it's the owner. */

/** Without its end, the agent only hears that the call may have run. So one hiccup of the database mustn't lose it. */
const TRIES_TO_FINISH = 5;

/** What a call would do as things are now. */
export interface Description {
  readonly action: string;
  readonly preview: string | undefined;
  /** Stands for all of what the owner was shown. Approving takes it back. */
  readonly seen: string;
  /** Whether the agent's level or the tool makes it ask, whatever this call is about. */
  readonly wouldAskAnyway: boolean;
}

/** Whether the tool reads the saved input as the owner sees it. A deploy can change the tool, or how inputs are saved. */
function isAsShown({ clean }: Tool, input: unknown): boolean {
  try {
    return isDeepStrictEqual(clean(input), input);
  } catch {
    return false;
  }
}

/** What still allows a request to run, or undefined when something changed since it was asked. */
async function findAllowed(
  request: SavedRequest,
): Promise<(FoundTool & { caller: AgentCaller }) | undefined> {
  const { userId, agentId, service, connection } = request;
  const found = await findTool(userId, request.tool);
  const caller = await findAgent(userId, agentId);
  if (!found || !caller) return undefined;
  if (!isAsShown(found.tool, request.input)) return undefined;
  if (mayCall(caller, found.connector, found.tool) === "refuse") {
    return undefined;
  }
  const isSame = connection === (await connectionVersion(userId, service));
  return isSame ? { ...found, caller } : undefined;
}

async function describe(
  { userId, input }: SavedRequest,
  found: FoundTool & { caller: AgentCaller },
): Promise<Description> {
  const summary = await describeCall(userId, found, input);
  const seen = createHash("sha256")
    .update(JSON.stringify([found.tool.name, input, summary]))
    .digest("hex");
  const { caller, connector, tool } = found;
  const wouldAskAnyway = mayCall(caller, connector, tool) === "ask";
  return { ...summary, seen, wouldAskAnyway };
}

/**
 * Describes a waiting request, looking everything up again. Undefined when it
 * can't run any more, and then it's ended. Throws a ToolError when the tool
 * would refuse it now.
 */
export async function describeRequest(
  request: SavedRequest,
): Promise<Description | undefined> {
  const allowed = await findAllowed(request);
  if (allowed) return describe(request, allowed);
  await endRequest(request.userId, request.id, "cancelled");
}

/** What waits for the owner, newest first. Ends the requests that can't run any more. */
export async function listWaiting(userId: string): Promise<SavedRequest[]> {
  const requests = await listRequests(userId, ["waiting"]);
  const checked = await Promise.all(
    requests.map(async (request) => {
      if (await findAllowed(request)) return [request];
      await endRequest(userId, request.id, "cancelled");
      return [];
    }),
  );
  return checked.flat();
}

export type Decision =
  /** Where the request is now, and what came of the call if this decision ran it. */
  | { readonly status: ApprovalStatus; readonly result?: ToolResult }
  /** Not run, because it would no longer do what the owner was shown, or because all agents are paused. */
  | { readonly status: "changed" | "paused" };

async function statusOf(userId: string, id: string): Promise<Decision> {
  const request = await readRequest(userId, id);
  if (request) return { status: request.status };
  throw new ToolError("not_found", "There is no such request.");
}

/** Looking the call up can take seconds, and the owner may pause or decide meanwhile. */
async function whyNotStarted(userId: string, id: string): Promise<Decision> {
  const decision = await statusOf(userId, id);
  const isPaused =
    decision.status === "waiting" && (await readPause(userId)) !== undefined;
  return isPaused ? { status: "paused" } : decision;
}

/**
 * Runs the call, if it's still what the owner saw. `seen` comes from the
 * description they were shown. However often and from wherever this is called,
 * the call runs at most once.
 */
export async function approve(
  userId: string,
  id: string,
  seen: string,
): Promise<Decision> {
  await tidyRequests();
  const request = await readRequest(userId, id);
  if (request?.status !== "waiting") return statusOf(userId, id);
  const allowed = await findAllowed(request);
  if (!allowed) {
    await endRequest(userId, id, "cancelled");
    return statusOf(userId, id);
  }
  if (allowed.caller.isPaused) return { status: "paused" };
  const { seen: now } = await describe(request, allowed);
  if (now !== seen) return { status: "changed" };
  if (!(await startRequest(userId, id))) return whyNotStarted(userId, id);

  const { tool, input } = request;
  // It still runs for the agent, and that has no other way in than MCP.
  const result = await logged(allowed.caller, "mcp", tool, input, async () => {
    const result = await attempt(
      () => runTool(userId, allowed, input, { isApproved: true }),
      tool,
    );
    await note(
      `the end of an approved call of ${tool}`,
      () => finishRequest(request, result),
      { tries: TRIES_TO_FINISH },
    );
    return { result, approvalId: id };
  });
  return { status: "done", result };
}

export async function deny(userId: string, id: string): Promise<Decision> {
  await tidyRequests();
  await endRequest(userId, id, "denied");
  return statusOf(userId, id);
}
