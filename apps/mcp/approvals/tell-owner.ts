import { titleShown } from "../calls/run-tool";
import { readRequest } from "../db/approvals";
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
    const { service, tool, agentName, expiresAt } = request;
    return {
      title: `Approval: ${await titleShown(service, tool)}`,
      from: agentName,
      text: `asks, in ${label}.`,
      path: `/approvals/${id}`,
      endsAt: expiresAt,
    };
  });
}
