import { delegatedAnswer } from "../db/approval-answers";
import { findAsked, tidyRequests } from "../db/approvals";
import type { ApprovalStatus } from "../db/schema/approvals";
import { originalRequest } from "./delegation";

export { keepWorkerReceipt } from "../db/approvals";

import { findSignInOf } from "../db/sign-ins";

export { recoverWorkerApprovals } from "../db/approvals";

/** What somebody else than the owner and the agent may know of a request. */
export interface Asked {
  readonly status: ApprovalStatus;
  /** The tool's name, which is ours. */
  readonly tool: string;
  readonly agentId: string;
  readonly delegatedActivityId: string | null;
  readonly changedAt: Date;
  readonly hasResult: boolean;
  readonly workerRunId: string | null;
  readonly retrySpecWithRun: boolean;
  readonly unscopedSpecIsRunning: boolean;
}

/**
 * Where a request of this owner's stands, for the queue: it tells a worker
 * that its request was answered. It gets no more than this, so what a call
 * says and what came of it can't reach a worker's thread by mistake.
 * Undefined when the owner has no request with this ID.
 */
export async function askedOf(
  userId: string,
  request: string,
  forRun?: string,
): Promise<Asked | undefined> {
  // One that ran out counts as that from now on.
  await tidyRequests();
  const found = await findAsked(userId, request, forRun);
  if (!found) return undefined;
  const { unscopedSpec, individuallyPaused, ...asked } = found;
  const unscopedCliSpec =
    unscopedSpec && (await findSignInOf(userId, asked.agentId)) !== undefined;
  return {
    ...asked,
    retrySpecWithRun:
      unscopedCliSpec &&
      (asked.status === "waiting" ||
        (asked.status === "done" && individuallyPaused)),
    unscopedSpecIsRunning: unscopedCliSpec && asked.status === "running",
  };
}

const original = (context: string) => JSON.stringify(originalRequest(context));

export interface WorkerApproval {
  readonly agentName: string;
  readonly receipt?: { readonly context: string; readonly answer: string };
}

/** Attribution goes to the worker. The exact receipt requires the requester's identity. */
export async function answerForWorker(
  userId: string,
  asked: Asked | undefined,
  agentId: string | null,
): Promise<WorkerApproval | undefined> {
  const activityId = asked?.delegatedActivityId;
  const saved = activityId
    ? await delegatedAnswer(userId, activityId)
    : undefined;
  if (!saved) return undefined;
  return {
    agentName: saved.agentName,
    ...(asked?.agentId === agentId && {
      receipt: { context: original(saved.context), answer: saved.answer },
    }),
  };
}
