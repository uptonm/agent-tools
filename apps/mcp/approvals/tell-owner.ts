import { titleShown } from "../calls/run-tool";
import { readRequest } from "../db/approvals";
import { findRun } from "../db/queue";
import { notify } from "../notify/notify";
import type { AnyToolbox } from "../toolboxes";

/**
 * Tells the owner about a request that was just saved. It says which tool, and
 * nothing of what the call is about: anybody can read a lock screen.
 */
export function tellOwner(
  userId: string,
  id: string,
  { label }: Pick<AnyToolbox, "label">,
): void {
  notify(userId, async () => {
    const request = await readRequest(userId, id);
    if (request?.status !== "waiting") return undefined;
    const { service, tool, agentName, expiresAt, workerRunId } = request;
    const worker = workerRunId
      ? await findRun(userId, workerRunId).catch(() => undefined)
      : undefined;
    return {
      reason: "approval",
      title: `Approval: ${await titleShown(service, tool)}`,
      from: agentName,
      text: `asks, in ${label}.`,
      context: worker ? `${worker.task} · ${label}` : label,
      model: worker?.model ?? undefined,
      path: `/approvals/${id}`,
      endsAt: expiresAt,
    };
  });
}
