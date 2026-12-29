import { isDeepStrictEqual } from "node:util";
import type { Tool } from "@agent-tools/internal";
import { mayCall } from "../access/may-call";
import {
  confirmedAccess,
  REQUEST_ACCESS,
  requestedChange,
} from "../access/requested";
import type { AgentCaller } from "../auth/caller";
import { type FoundTool, findTool } from "../calls/run-tool";
import { findAgentToCarryOut } from "../db/agents";
import {
  endRequest,
  listRequests,
  readRequest,
  type SavedRequest,
} from "../db/approvals";
import { workerRunFor } from "../db/queue";
import { connectionVersion } from "./connection-version";

/** The calls that wait for the owner. Nothing here answers one: that's `decide.ts`. */

/** Whether the tool reads the saved input as the owner sees it. A deploy can change the tool, or how inputs are saved. */
function isAsShown({ clean }: Tool, input: unknown): boolean {
  try {
    return isDeepStrictEqual(clean(input), input);
  } catch {
    return false;
  }
}

export type Allowed = FoundTool & { caller: AgentCaller };

/** A live worker run can carry on during a sign-in pause. */
export async function pausesRequest(
  caller: AgentCaller,
  workerRunId?: string | null,
): Promise<boolean> {
  if (!caller.isPaused) return false;
  if (caller.isGloballyPaused || !workerRunId) return true;
  const run = await workerRunFor(caller.userId, caller.agentId, workerRunId);
  return !run || run.state === "waits";
}

/** What still allows a request to run, or undefined when something changed since it was asked. */
export async function findAllowed(
  request: SavedRequest,
  look = { findTool, findAgentToCarryOut, connectionVersion },
): Promise<Allowed | undefined> {
  const { userId, agentId, service, connection } = request;
  const found = await look.findTool(userId, request.tool);
  const caller = await look.findAgentToCarryOut(userId, agentId);
  if (!found || !caller) return undefined;
  if (!isAsShown(found.tool, request.input)) return undefined;
  if (mayCall(caller, found.toolbox, found.tool) === "refuse") {
    return undefined;
  }
  if (request.tool === REQUEST_ACCESS) {
    const input = confirmedAccess.safeParse(request.input);
    if (!input.success) return;
    const target = await look.findTool(userId, input.data.tool);
    const plan =
      target && requestedChange(caller.permissions, target, input.data);
    return plan && plan.version === connection
      ? { ...found, caller }
      : undefined;
  }
  const isSame =
    connection ===
    (await look.connectionVersion(
      userId,
      service,
      found.tool.fromApi?.since,
      found.tool.name,
    ));
  return isSame ? { ...found, caller } : undefined;
}

/** Share only identical lookups within a single list snapshot. A later read,
 * preview or decision always checks current grants and connections again. */
function together<Args extends unknown[], Result>(
  read: (...args: Args) => Promise<Result>,
) {
  const pending = new Map<string, Promise<Result>>();
  return (...args: Args) => {
    const key = JSON.stringify(args);
    let result = pending.get(key);
    if (!result) {
      result = read(...args);
      pending.set(key, result);
    }
    return result;
  };
}

/**
 * What waits for the owner, newest first. Requests that can't run any more are
 * left out, and this ends them, unless it's for an agent that only looks.
 */
export async function listWaiting(
  userId: string,
  { onlyLooks = false } = {},
): Promise<SavedRequest[]> {
  const requests = await listRequests(userId, ["waiting"]);
  const look = {
    findTool: together(findTool),
    findAgentToCarryOut: together(findAgentToCarryOut),
    connectionVersion: together(connectionVersion),
  };
  const checked = await Promise.all(
    requests.map(async (request) => {
      if (await findAllowed(request, look)) return [request];
      if (!onlyLooks) await endRequest(userId, request.id, "cancelled");
      return [];
    }),
  );
  return checked.flat();
}

/** A request that the owner can still decide about, with its tool. Undefined for any other. */
export async function findWaiting(
  userId: string,
  id: string,
): Promise<
  { request: SavedRequest; tool: Tool; allowed: Allowed } | undefined
> {
  const request = await readRequest(userId, id);
  if (request?.status !== "waiting" || isLate(request)) return undefined;
  const allowed = await findAllowed(request);
  return allowed && { request, tool: allowed.tool, allowed };
}

/** Nobody can decide about it any more, though the clean-up may not have noted that yet. */
export const isLate = ({ expiresAt }: SavedRequest): boolean =>
  expiresAt <= new Date();

/** "comment on issue ENG-18". Undefined once its values are deleted, or when the tool wouldn't take them any more. */
export function actionOf(
  { input }: Pick<SavedRequest, "input">,
  tool: Tool | undefined,
): string | undefined {
  if (input === undefined) return undefined;
  try {
    return tool?.actionOf?.(input);
  } catch {
    return undefined;
  }
}
