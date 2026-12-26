import { delegatedAnswer } from "../db/approval-answers";
import { findAsked, tidyRequests } from "../db/approvals";
import type { ApprovalStatus } from "../db/schema/approvals";
import { originalRequest } from "./delegation";

/** What somebody else than the owner and the agent may know of a request. */
export interface Asked {
  readonly status: ApprovalStatus;
  /** The tool's name, which is ours. */
  readonly tool: string;
  readonly agentId: string;
  readonly delegatedActivityId: string | null;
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
): Promise<Asked | undefined> {
  // One that ran out counts as that from now on.
  await tidyRequests();
  return findAsked(userId, request);
}

/** The original call goes only to the run whose agent actually made it. */
export async function answerForRequester(
  userId: string,
  asked: Asked | undefined,
  agentId: string | null,
) {
  const activityId = asked?.delegatedActivityId;
  const answer =
    activityId && asked.agentId === agentId
      ? await delegatedAnswer(userId, activityId)
      : undefined;
  return (
    answer && {
      ...answer,
      context: JSON.stringify(originalRequest(answer.context)),
    }
  );
}
