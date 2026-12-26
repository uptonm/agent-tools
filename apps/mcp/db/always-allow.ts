import { type Tool, ToolError } from "@agent-tools/internal";
import { mayCall } from "../access/may-call";
import {
  change,
  mayAlwaysAllow,
  type Permissions,
} from "../access/permissions";
import type { Toolbox } from "../toolboxes";
import {
  holdPermissions,
  replacePermissions,
  type Transaction,
} from "./agents";
import { type SavedRequest, startRequest } from "./approvals";
import { db } from "./client";

interface Found {
  readonly toolbox: Toolbox;
  readonly tool: Tool;
}

/**
 * Starts a request like `startRequest`, if its agent may still make that call
 * at this moment. Nobody can change what it may do between the look and the
 * start. `alongside` runs with the start, both or neither.
 */
export const startIfAllowed = (
  request: SavedRequest,
  { toolbox, tool }: Found,
  alongside?: (transaction: Transaction, now: Permissions) => Promise<unknown>,
  delegatedActivityId?: string,
): Promise<string | undefined> =>
  db().transaction(async (transaction) => {
    const { userId, agentId } = request;
    const now = await holdPermissions(transaction, userId, agentId);
    if (!now) return undefined;
    const access = {
      kind: "agent",
      isWaiting: false,
      permissions: now,
    } as const;
    if (mayCall(access, toolbox, tool) === "refuse") return undefined;
    const startedAt = await startRequest(
      request,
      transaction,
      delegatedActivityId,
    );
    if (startedAt) await alongside?.(transaction, now);
    return startedAt;
  });

/**
 * The same, and sets its tool to Allow for its agent. Who presses twice does it
 * once: the second time there's nothing to start, so what the owner set since
 * stays.
 */
export async function startAndAlwaysAllow(
  request: SavedRequest,
  found: Found,
  alongside?: (transaction: Transaction) => Promise<void>,
  delegatedActivityId?: string,
): Promise<string | undefined> {
  const { fromApi } = found.tool;
  if (!mayAlwaysAllow(found.tool)) return undefined;
  return startIfAllowed(
    request,
    found,
    async (transaction, now) => {
      if (
        alongside &&
        mayCall(
          { kind: "agent", isWaiting: false, permissions: now },
          found.toolbox,
          found.tool,
        ) !== "ask"
      ) {
        throw new ToolError(
          "invalid_input",
          "Always allow is no longer offered.",
        );
      }
      await alongside?.(transaction);
      const next = change(now, {
        tool: request.tool,
        setting: "allow",
        ...(fromApi && { since: fromApi.since }),
      });
      return replacePermissions(transaction, request.agentId, next);
    },
    delegatedActivityId,
  );
}
