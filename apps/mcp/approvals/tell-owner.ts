import type { Connector } from "@agent-tools/internal";
import { readRequest } from "../db/approvals";
import { notify } from "../notify/notify";
import { titleOf } from "../services/words";

/**
 * Tells the owner about a request that was just saved. It says which tool, and
 * nothing of what the call is about: anybody can read a lock screen.
 */
export function tellOwner(
  userId: string,
  id: string,
  { label }: Pick<Connector, "label">,
): void {
  notify(userId, async () => {
    const request = await readRequest(userId, id);
    if (request?.status !== "waiting") return undefined;
    const { service, tool, agentName, expiresAt } = request;
    return {
      title: `Approval: ${titleOf(service, tool)}`,
      from: agentName,
      text: `asks, in ${label}.`,
      path: `/approvals/${id}`,
      endsAt: expiresAt,
    };
  });
}
