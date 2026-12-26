import type { ServiceAsks, Tool } from "@agent-tools/internal";
import { and, eq, sql } from "drizzle-orm";
import { mayCall } from "../access/may-call";
import type { Toolbox } from "../toolboxes";
import { holdPermissions } from "./agents";
import { NOTHING_LEFT, type SavedRequest, sealQuestion } from "./approvals";
import { db } from "./client";
import { approvals } from "./schema/approvals";

/**
 * Gives a request back to the owner after it started, because nothing was
 * changed: the service asks them something first, or their answer to that no
 * longer fits. Then `asks` is undefined, and they see the request from the start.
 *
 * This is the only way back from `running`. It's only for the run that began
 * at `startedAt`, so a try that comes too late can't stop another run. The
 * time to decide still counts from when the agent asked.
 */
export async function sendBack(
  request: SavedRequest,
  { toolbox, tool }: { toolbox: Toolbox; tool: Tool },
  startedAt: string,
  asks: ServiceAsks | undefined,
  delegatedActivityId?: string,
): Promise<void> {
  const { userId, agentId, id } = request;
  await db().transaction(async (transaction) => {
    // What ends an agent's requests skips one that runs. So it's looked up again here.
    const permissions = await holdPermissions(transaction, userId, agentId);
    const access = permissions && {
      kind: "agent" as const,
      isWaiting: false,
      permissions,
    };
    const isAllowed = access && mayCall(access, toolbox, tool) !== "refuse";
    await transaction
      .update(approvals)
      .set({
        ...(isAllowed
          ? {
              status: "waiting" as const,
              encryptedQuestion: asks
                ? sealQuestion(request, asks, true, delegatedActivityId)
                : null,
            }
          : { status: "cancelled" as const, ...NOTHING_LEFT }),
        delegatedActivityId: null,
        changedAt: sql`now()`,
      })
      .where(
        and(
          eq(approvals.id, id),
          eq(approvals.status, "running"),
          sql`${approvals.changedAt} = ${startedAt}::timestamptz`,
        ),
      );
  });
}
