import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
  AnswerOutdated,
  type QuestionChoice,
  ServiceAsks,
  type Tool,
  type ToolContext,
  ToolError,
  type ToolResult,
  type ToolSummary,
} from "@agent-tools/internal";
import { mayCall } from "../access/may-call";
import type { AgentCaller } from "../auth/caller";
import { logged } from "../calls/log-call";
import { type FoundTool, findTool, runTool } from "../calls/run-tool";
import { findAgentToCarryOut } from "../db/agents";
import { startAndAlwaysAllow } from "../db/always-allow";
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
import type { ApprovalStatus } from "../db/schema/approvals";
import { sendBack } from "../db/send-back";
import { attempt } from "../server/attempt";
import { note } from "../server/note";
import { connectionVersion } from "./connection-version";
import { describeCall } from "./describe-call";

/** The one place where the owner's decisions are carried out. Whoever calls this has checked that it's the owner. */

/** Without its end, the agent only hears that the call may have run. So one hiccup of the database mustn't lose it. */
const TRIES_TO_FINISH = 5;

/** What a call would do as things are now. */
export interface Description extends Partial<ToolSummary> {
  /** Stands for all of what the owner was shown. Approving takes it back. */
  readonly seen: string;
}

/** Whether the tool reads the saved input as the owner sees it. A deploy can change the tool, or how inputs are saved. */
function isAsShown({ clean }: Tool, input: unknown): boolean {
  try {
    return isDeepStrictEqual(clean(input), input);
  } catch {
    return false;
  }
}

type Allowed = FoundTool & { caller: AgentCaller };

/** What still allows a request to run, or undefined when something changed since it was asked. */
async function findAllowed(
  request: SavedRequest,
): Promise<Allowed | undefined> {
  const { userId, agentId, service, connection } = request;
  const found = await findTool(userId, request.tool);
  const caller = await findAgentToCarryOut(userId, agentId);
  if (!found || !caller) return undefined;
  if (!isAsShown(found.tool, request.input)) return undefined;
  if (mayCall(caller, found.toolbox, found.tool) === "refuse") {
    return undefined;
  }
  const isSame =
    connection ===
    (await connectionVersion(userId, service, found.tool.fromApi?.since));
  return isSame ? { ...found, caller } : undefined;
}

async function describe(
  { input, question }: SavedRequest,
  found: Allowed,
): Promise<Description> {
  const summary = await describeCall(found.caller, found, input);
  const seen = createHash("sha256")
    .update(JSON.stringify([found.tool.name, input, summary, question]))
    .digest("hex");
  return { ...summary, seen };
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

/**
 * Looking the call up can take seconds, and the owner may pause or decide
 * meanwhile. Or the service asked something on another device.
 */
async function whyNotStarted(userId: string, id: string): Promise<Decision> {
  const decision = await statusOf(userId, id);
  if (decision.status !== "waiting") return decision;
  const isPaused = (await readPause(userId)) !== undefined;
  return { status: isPaused ? "paused" : "changed" };
}

/** Runs what was just started, and saves what came of it. */
async function run(
  request: SavedRequest,
  allowed: Allowed,
  startedAt: string,
  answer: ToolContext["answer"],
): Promise<Decision> {
  const { userId, id, tool, input } = request;
  /** Both say for certain that nothing was changed. Any other failure is the end of the request. */
  let undone: ServiceAsks | AnswerOutdated | undefined;
  // It still runs for the agent, and that has no other way in than MCP.
  const result = await logged(allowed.caller, "mcp", tool, input, async () => {
    const result = await attempt(async () => {
      try {
        return await runTool(allowed.caller, allowed, input, answer);
      } catch (error) {
        if (error instanceof ServiceAsks || error instanceof AnswerOutdated) {
          undone = error;
        }
        throw error;
      }
    }, tool);
    const asks = undone instanceof ServiceAsks ? undone : undefined;
    await note(
      `the end of an approved call of ${tool}`,
      () =>
        undone
          ? sendBack(request, allowed, startedAt, asks)
          : finishRequest(request, result),
      { tries: TRIES_TO_FINISH },
    );
    return { result, approvalId: id };
  });
  if (!undone) return { status: "done", result };
  const decision = await statusOf(userId, id);
  const isFromStart =
    undone instanceof AnswerOutdated && decision.status === "waiting";
  return isFromStart ? { status: "changed" } : decision;
}

/** Starts a request, if it's still what the owner saw and nothing forbids it. */
async function decide(
  userId: string,
  id: string,
  seen: string,
  /** What to send along, once it's certain that the owner saw this request with this question. */
  answerTo: (request: SavedRequest) => ToolContext["answer"] | "changed",
  start: (
    request: SavedRequest,
    found: FoundTool,
  ) => Promise<string | undefined> = (request) => startRequest(request),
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
  const answer = answerTo(request);
  if (answer === "changed") return { status: "changed" };
  const startedAt = await start(request, allowed);
  if (!startedAt) return whyNotStarted(userId, id);
  return run(request, allowed, startedAt, answer);
}

/** A service's own question needs an answer, and not only a yes to the request. */
const unlessAsked = ({ question }: SavedRequest) =>
  question ? "changed" : undefined;

/**
 * Runs the call, if it's still what the owner saw. `seen` comes from the
 * description they were shown. However often and from wherever this is called,
 * the call runs at most once.
 *
 * It can come back as `waiting`: then the service asks the owner something
 * itself, and nothing was changed. Such a request needs `answerQuestion`.
 */
export const approve = (
  userId: string,
  id: string,
  seen: string,
): Promise<Decision> => decide(userId, id, seen, unlessAsked);

/**
 * Approves a request, and sets its tool to Allow for its agent from then on.
 * Both come from the saved request. It only counts while that still waits, so
 * nothing is set by a press that comes too late, or by a second one.
 */
export const alwaysAllow = (
  userId: string,
  id: string,
  seen: string,
): Promise<Decision> =>
  decide(userId, id, seen, unlessAsked, startAndAlwaysAllow);

/**
 * Answers the service's own question about a request, with one of its choices.
 * A yes approves the request too and runs it, like `approve`. A no is the same
 * as `deny`, and the service never hears of it. The service can ask again.
 */
export async function answerQuestion(
  userId: string,
  id: string,
  seen: string,
  choice: string,
): Promise<Decision> {
  const isChosen = ({ value }: QuestionChoice) => value === choice;
  const request = await readRequest(userId, id);
  if (request?.question?.choices.find(isChosen)?.isNo) return deny(userId, id);
  return decide(userId, id, seen, ({ question, questionState }) => {
    if (!question || questionState === undefined) return "changed";
    if (question.choices.some((each) => isChosen(each) && !each.isNo)) {
      return { choice, state: questionState };
    }
    throw new ToolError(
      "invalid_input",
      `${question.from} didn't offer that answer. It didn't run.`,
    );
  });
}

/** Always works while a request waits, also with a question or during a pause. */
export async function deny(userId: string, id: string): Promise<Decision> {
  await tidyRequests();
  await endRequest(userId, id, "denied");
  return statusOf(userId, id);
}
