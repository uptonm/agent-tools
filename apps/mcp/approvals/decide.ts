import {
  AnswerOutdated,
  type QuestionChoice,
  ServiceAsks,
  type ToolContext,
  ToolError,
  type ToolResult,
} from "@agent-tools/internal";
import { mayCall } from "../access/may-call";
import { offersAlwaysAllow } from "../access/permissions";
import { confirmedAccess, REQUEST_ACCESS } from "../access/requested";
import { logged } from "../calls/log-call";
import { markOutside } from "../calls/outside-text";
import { findTool, runTool, runWorkerSpec } from "../calls/run-tool";
import { findAgent } from "../db/agents";
import {
  startAccessGrant,
  startAndAlwaysAllow,
  startIfAllowed,
} from "../db/always-allow";
import type { SaveDelegation } from "../db/approval-answers";
import {
  denySeen,
  endRequest,
  finishRequest,
  readRequest,
  type SavedRequest,
  tidyRequests,
} from "../db/approvals";
import { db } from "../db/client";
import type { ApprovalStatus } from "../db/schema/approvals";
import { sendBack } from "../db/send-back";
import { isCliPlace } from "../db/sign-ins";
import { WORKER_SPEC_TOOLS } from "../queue/tool-names";
import { attempt } from "../server/attempt";
import { note } from "../server/note";
import { type Description, describeSavedCall } from "./describe-call";
import { type Allowed, findAllowed, pausesRequest } from "./look";

/** Carries out approvals from the owner's page or the delegated answer gateway. */

/** Without its end, the agent only hears that the call may have run. So one hiccup of the database mustn't lose it. */
const TRIES_TO_FINISH = 5;

/**
 * Describes a waiting request, looking everything up again. Undefined when it
 * can't run any more, and then it's ended. Throws a ToolError when the tool
 * would refuse it now.
 */
export async function describeRequest(
  request: SavedRequest,
): Promise<Description | undefined> {
  const allowed = await findAllowed(request);
  if (allowed) return describeSavedCall(request, allowed);
  await endRequest(request.userId, request.id, "cancelled");
}

export type Decision =
  /** Where the request is now, and what came of the call if this decision ran it. */
  | { readonly status: ApprovalStatus; readonly result?: ToolResult }
  /** Not run because the request changed or its agent is paused. */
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
async function whyNotStarted({
  userId,
  id,
  agentId,
  workerRunId,
}: SavedRequest): Promise<Decision> {
  const decision = await statusOf(userId, id);
  if (decision.status !== "waiting") return decision;
  const agent = await findAgent(userId, agentId);
  const isPaused = agent && (await pausesRequest(agent, workerRunId));
  return { status: isPaused ? "paused" : "changed" };
}

/** Runs what was just started, and saves what came of it. */
async function run(
  request: SavedRequest,
  allowed: Allowed,
  startedAt: string,
  answer: ToolContext["answer"],
  /** What the owner was shown as the answer. Then the agent gets that, and nothing runs again. */
  shown: unknown,
  delegatedActivityId?: string,
): Promise<Decision> {
  const { userId, id, tool, input, workerRunId } = request;
  /** Both say for certain that nothing was changed. Any other failure is the end of the request. */
  let undone: ServiceAsks | AnswerOutdated | undefined;
  // It still runs for the agent, by the way that it has in.
  const via = isCliPlace(request.agentReturnsTo) ? "cli" : "mcp";
  const result = await logged(
    allowed.caller,
    via,
    tool,
    input,
    async (activityId, dispatchedWith) => {
      const result = await attempt(async () => {
        if (shown !== undefined) return markOutside(shown);
        try {
          return workerRunId && WORKER_SPEC_TOOLS.includes(tool)
            ? await runWorkerSpec(allowed.caller, allowed, input, workerRunId)
            : await runTool(allowed.caller, allowed, input, {
                answer,
                approvedConnection: request.connection,
                dispatchedWith,
                execution: {
                  activityId,
                  approvedRequest: id,
                },
              });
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
            ? sendBack(request, allowed, startedAt, asks, delegatedActivityId)
            : finishRequest(request, result),
        { tries: TRIES_TO_FINISH },
      );
      return { result, approvalId: id };
    },
  );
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
  seen: string | ((description: Description) => boolean),
  /** What to send along, once it's certain that the owner saw this request with this question. */
  answerTo: (request: SavedRequest) => ToolContext["answer"] | "changed",
  start: (
    request: SavedRequest,
    found: Allowed,
    description: Description,
  ) => Promise<string | undefined> = (request, found) =>
    startIfAllowed(request, found),
  delegated?: { revision: string; activityId: string },
): Promise<Decision> {
  await tidyRequests();
  const request = await readRequest(userId, id);
  const expectedRevision = delegated?.revision;
  if (
    expectedRevision !== undefined &&
    request?.revision !== expectedRevision
  ) {
    return { status: "changed" };
  }
  if (request?.status !== "waiting") {
    return expectedRevision === undefined
      ? statusOf(userId, id)
      : { status: "changed" };
  }
  const allowed = await findAllowed(request);
  if (!allowed) {
    if (expectedRevision !== undefined) return { status: "changed" };
    await endRequest(userId, id, "cancelled");
    return statusOf(userId, id);
  }
  if (await pausesRequest(allowed.caller, request.workerRunId))
    return { status: "paused" };
  const description = await describeSavedCall(request, allowed);
  if (
    typeof seen === "string" ? description.seen !== seen : !seen(description)
  ) {
    return { status: "changed" };
  }
  const answer = answerTo(request);
  if (answer === "changed") return { status: "changed" };
  const startedAt = await start(request, allowed, description);
  if (!startedAt) {
    return expectedRevision === undefined
      ? whyNotStarted(request)
      : { status: "changed" };
  }
  return run(
    request,
    allowed,
    startedAt,
    answer,
    description.answer,
    delegated?.activityId,
  );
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
): Promise<Decision> =>
  decide(userId, id, seen, unlessAsked, async (request, found) => {
    if (request.tool !== REQUEST_ACCESS) return startIfAllowed(request, found);
    const input = confirmedAccess.parse(request.input);
    const target = await findTool(userId, input.tool);
    return target && startAccessGrant(request, found, target);
  });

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
  decide(userId, id, seen, unlessAsked, (request, found) =>
    startAndAlwaysAllow(request, found),
  );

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
  return decide(userId, id, seen, serviceAnswer(choice));
}

const serviceAnswer =
  (choice: string) =>
  ({
    question,
    questionState,
  }: SavedRequest): ToolContext["answer"] | "changed" => {
    if (!question || questionState === undefined) return "changed";
    if (question.choices.some((each) => each.value === choice && !each.isNo)) {
      return { choice, state: questionState };
    }
    throw new ToolError(
      "invalid_input",
      `${question.from} didn't offer that answer. It didn't run.`,
    );
  };

/** Always works while a request waits, also with a question or during a pause. */
export async function deny(userId: string, id: string): Promise<Decision> {
  await tidyRequests();
  await endRequest(userId, id, "denied");
  return statusOf(userId, id);
}

/** The same start, service answer and denial as on the page, with an audit
 * record committed alongside the transition out of waiting. */
export async function answerDelegatedRequest(
  request: SavedRequest,
  decision: "yes" | "no" | "always-allow" | "choice",
  choice: QuestionChoice | undefined,
  matches: (description: Description) => boolean,
  save: (description?: Description) => SaveDelegation,
  activityId: string,
): Promise<Decision> {
  if (request.tool === REQUEST_ACCESS)
    throw new ToolError(
      "not_allowed",
      "Only the owner can decide this request.",
    );
  if (decision === "no" || choice?.isNo) {
    const denied = await db().transaction(async (transaction) => {
      if (!(await denySeen(request, transaction, activityId))) return false;
      await save()(transaction);
      return true;
    });
    return { status: denied ? "denied" : "changed" };
  }
  if (request.question && !choice) {
    throw new ToolError(
      "invalid_input",
      "Use one of the service's offered answers.",
    );
  }
  return decide(
    request.userId,
    request.id,
    matches,
    choice ? serviceAnswer(choice.value) : unlessAsked,
    (current, allowed, description) => {
      const verdict = mayCall(allowed.caller, allowed.toolbox, allowed.tool);
      if (decision === "always-allow") {
        if (
          !offersAlwaysAllow(
            verdict === "ask" ? "ask" : undefined,
            allowed.tool,
          )
        ) {
          throw new ToolError(
            "invalid_input",
            "Always allow is no longer offered.",
          );
        }
        return startAndAlwaysAllow(
          current,
          allowed,
          save(description),
          activityId,
        );
      }
      return startIfAllowed(current, allowed, save(description), activityId);
    },
    { revision: request.revision, activityId },
  );
}
