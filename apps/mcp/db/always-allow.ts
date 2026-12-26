import type { Tool } from "@agent-tools/internal";
import { change, mayAlwaysAllow } from "../access/permissions";
import { holdPermissions, replacePermissions } from "./agents";
import { type SavedRequest, startRequest } from "./approvals";
import { db } from "./client";

/**
 * Starts a request like `startRequest`, and sets its tool to Allow for its
 * agent, both or neither. Who presses twice does it once: the second time there's
 * nothing to start, so what the owner set since stays.
 */
export const startAndAlwaysAllow = (
  request: SavedRequest,
  approved: Pick<Tool, "fromApi">,
): Promise<string | undefined> =>
  db().transaction(async (transaction) => {
    const { userId, agentId, tool } = request;
    const now = await holdPermissions(transaction, userId, agentId);
    if (!now) return undefined;
    if (!mayAlwaysAllow(approved)) return undefined;
    const startedAt = await startRequest(request, transaction);
    if (startedAt) {
      const next = change(now, {
        tool,
        setting: "allow",
        ...(approved.fromApi && { since: approved.fromApi.since }),
      });
      await replacePermissions(transaction, agentId, next);
    }
    return startedAt;
  });
