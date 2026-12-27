import { isDeepStrictEqual } from "node:util";
import { type Tool, ToolError } from "@agent-tools/internal";
import { and, eq } from "drizzle-orm";
import { mayCall } from "../access/may-call";
import {
  change,
  mayAlwaysAllow,
  type Permissions,
} from "../access/permissions";
import {
  confirmedAccess,
  REQUEST_ACCESS,
  requestedChange,
} from "../access/requested";
import type { Toolbox } from "../toolboxes";
import { recordAgentAccess } from "./agent-access";
import {
  holdPermissions,
  replacePermissions,
  type Transaction,
} from "./agents";
import { type SavedRequest, startRequest } from "./approvals";
import { db } from "./client";
import { approvalAnswers } from "./schema/approval-answers";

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
  stillMatches?: (permissions: Permissions) => boolean,
): Promise<string | undefined> =>
  db().transaction(async (transaction) => {
    const { userId, agentId } = request;
    const now = await holdPermissions(transaction, userId, agentId);
    if (!now || (stillMatches && !stillMatches(now))) return undefined;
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

/** Only the owner's explicit grant. Check the exact state again under the
 * agent lock before transitioning the request and writing its one override. */
export async function startAccessGrant(
  request: SavedRequest,
  found: Found,
  target: Found,
) {
  if (
    request.tool !== REQUEST_ACCESS ||
    found.tool.name !== REQUEST_ACCESS ||
    request.workerRunId ||
    request.question
  )
    return;
  const input = confirmedAccess.parse(request.input);
  const plan = (now: Permissions) => requestedChange(now, target, input);
  return startIfAllowed(
    request,
    found,
    async (transaction, now) => {
      const grant = plan(now);
      if (!grant || grant.version !== request.connection)
        throw new Error("The requested permission changed.");
      await recordAgentAccess(transaction, {
        userId: request.userId,
        agentId: request.agentId,
        kind: "permissions",
      });
      await replacePermissions(
        transaction,
        request.agentId,
        change(now, grant.change),
      );
    },
    undefined,
    (now) => plan(now)?.version === request.connection,
  );
}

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
      if (!isDeepStrictEqual(now, next)) {
        const [actor] = delegatedActivityId
          ? await transaction
              .select({ id: approvalAnswers.agentId })
              .from(approvalAnswers)
              .where(
                and(
                  eq(approvalAnswers.userId, request.userId),
                  eq(approvalAnswers.activityId, delegatedActivityId),
                ),
              )
          : [];
        await recordAgentAccess(transaction, {
          userId: request.userId,
          agentId: request.agentId,
          kind: "permissions",
          actorAgentId: actor?.id,
        });
      }
      return replacePermissions(transaction, request.agentId, next);
    },
    delegatedActivityId,
  );
}
