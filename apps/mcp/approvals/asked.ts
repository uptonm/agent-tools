import { findAsked, tidyRequests } from "../db/approvals";
import type { ApprovalStatus } from "../db/schema/approvals";
import { findSignInOf } from "../db/sign-ins";

export { recoverWorkerApprovals } from "../db/approvals";

/** What somebody else than the owner and the agent may know of a request. */
export interface Asked {
  readonly status: ApprovalStatus;
  /** The tool's name, which is ours. */
  readonly tool: string;
  readonly agentId: string;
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
