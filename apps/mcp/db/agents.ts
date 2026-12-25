import { type PartId, partsOf } from "@agent-tools/internal";
import {
  and,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import { mayCall } from "../access/may-call";
import {
  type Level,
  levelOfPart,
  levelWithoutParts,
  lowerTo,
  lowest,
} from "../access/older-levels";
import {
  type Change,
  type Columns,
  change,
  NOTHING,
  OFF,
  type Permissions,
} from "../access/permissions";
import type { ToolList } from "../access/tool-list";
import type { AgentCaller } from "../auth/caller";
import type { AgentIdentity } from "../auth/clerk";
import { toolboxes } from "../toolboxes";
import { cancelRequests } from "./approvals";
import { db } from "./client";
import { ASK_TOOL, cancelMessages } from "./messages";
import { activity } from "./schema/activity";
import {
  agentApiGroups,
  agentColumns,
  agentLevels,
  agentPartLevels,
  agents,
  agentTools,
  pauses,
  refusedAgents,
} from "./schema/agents";
import { approvals } from "./schema/approvals";
import { cancelSuggestions, type OneRequest } from "./suggestions";

/** For each user. Only one that was approved at Clerk gets this far, so they're rarely more than one. */
const MOST_WAITING = 20;

const one = (userId: string, agentId: string) =>
  and(eq(agents.id, agentId), eq(agents.userId, userId));

const connected = (userId: string, agentId: string) =>
  and(one(userId, agentId), isNull(agents.disconnectedAt));

const allowed = (userId: string, agentId: string) =>
  and(connected(userId, agentId), isNotNull(agents.allowedAt));

export type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];

/**
 * An older version may have served since these were saved, during a deploy or
 * after a rollback. Where it saved another level, the lowest counts. One that
 * was changed there and changed back looks untouched, and an agent that was let
 * in there may do nothing here.
 */
async function readPermissions(
  database: Pick<Transaction, "select">,
  agentIds: string[],
): Promise<ReadonlyMap<string, Permissions>> {
  const [columns, tools, groups] = await Promise.all([
    database
      .select({
        saved: agentColumns,
        level: agentPartLevels.level,
        savedServiceLevel: agentPartLevels.serviceLevel,
        serviceLevel: agentLevels.level,
      })
      .from(agentColumns)
      .leftJoin(
        agentPartLevels,
        and(
          eq(agentPartLevels.agentId, agentColumns.agentId),
          eq(agentPartLevels.part, agentColumns.part),
        ),
      )
      .leftJoin(
        agentLevels,
        and(
          eq(agentLevels.agentId, agentColumns.agentId),
          eq(
            agentLevels.service,
            sql`split_part(${agentColumns.part}, '/', 1)`,
          ),
        ),
      )
      .where(inArray(agentColumns.agentId, agentIds)),
    database
      .select()
      .from(agentTools)
      .where(inArray(agentTools.agentId, agentIds)),
    database
      .select()
      .from(agentApiGroups)
      .where(inArray(agentApiGroups.agentId, agentIds)),
  ]);
  /** The most that an older version left, or everything when it changed nothing. */
  const leftBy = (saved: Level | null, now: Level | null): Level =>
    saved !== null && saved === now ? "allow" : (now ?? "off");
  return new Map(
    agentIds.map((id) => {
      const own = columns.filter(({ saved }) => saved.agentId === id);
      const levels = own.map((row): [PartId, Level] => [
        row.saved.part,
        lowest(
          leftBy(row.saved.level, row.level),
          leftBy(row.savedServiceLevel, row.serviceLevel),
        ),
      ]);
      const ownTools = tools.filter(({ agentId }) => agentId === id);
      const versions = ownTools.flatMap(({ tool, since }) =>
        since === null ? [] : [[tool, since] as const],
      );
      const apiGroups = groups.filter(({ agentId }) => agentId === id);
      const saved: Permissions = {
        ...(versions.length > 0 && { toolVersions: new Map(versions) }),
        ...(apiGroups.length > 0 && {
          groups: new Map(
            apiGroups.map(({ group, reads, writes, upTo }) => [
              group,
              { reads, writes, upTo },
            ]),
          ),
        }),
        columns: new Map(
          own.map(({ saved: { part, reads, writes } }): [PartId, Columns] => [
            part,
            { reads, writes },
          ]),
        ),
        tools: new Map(ownTools.map(({ tool, setting }) => [tool, setting])),
      };
      return [id, lowerTo(new Map(levels), saved)];
    }),
  );
}

/**
 * Saves all that an agent may do, and ends what it asked for and may no longer
 * do. Returns its messages that ended with it, for `withdrawEmpty`.
 */
export async function replacePermissions(
  transaction: Transaction,
  agentId: string,
  permissions: Permissions,
): Promise<OneRequest[]> {
  const access = { kind: "agent", isWaiting: false, permissions } as const;
  const refused = toolboxes.flatMap((toolbox) =>
    toolbox.tools
      .filter((tool) => mayCall(access, toolbox, tool) === "refuse")
      .map(({ name }) => name),
  );
  const parts = toolboxes.flatMap((toolbox) =>
    partsOf(toolbox).map((part) => ({
      agentId,
      part: part.id,
      ...(permissions.columns.get(part.id) ?? OFF),
      level: levelOfPart(part, permissions),
      serviceLevel: levelWithoutParts(toolbox, permissions),
    })),
  );
  const services = toolboxes.map((toolbox) => ({
    agentId,
    service: toolbox.service,
    level: levelWithoutParts(toolbox, permissions),
  }));
  const tools = [...permissions.tools].map(([tool, setting]) => ({
    agentId,
    tool,
    setting,
    since: permissions.toolVersions?.get(tool),
  }));
  const groups = [...(permissions.groups ?? [])].map(([group, setting]) => ({
    agentId,
    group,
    ...setting,
  }));
  await cancelRequests(transaction, agentId, refused);
  const ended = refused.includes(ASK_TOOL)
    ? await cancelMessages(transaction, agentId)
    : [];
  for (const table of [
    agentColumns,
    agentTools,
    agentApiGroups,
    agentPartLevels,
    agentLevels,
  ]) {
    await transaction.delete(table).where(eq(table.agentId, agentId));
  }
  await transaction.insert(agentColumns).values(parts);
  if (tools.length > 0) await transaction.insert(agentTools).values(tools);
  if (groups.length > 0)
    await transaction.insert(agentApiGroups).values(groups);
  await transaction.insert(agentPartLevels).values(parts);
  await transaction.insert(agentLevels).values(services);
  return ended;
}

/**
 * What an agent may do now, or undefined once it's disconnected. Until the
 * transaction ends, nobody can change that.
 */
export async function holdPermissions(
  transaction: Transaction,
  userId: string,
  agentId: string,
): Promise<Permissions | undefined> {
  const [agent] = await transaction
    .select({ id: agents.id })
    .from(agents)
    .where(allowed(userId, agentId))
    .for("no key update");
  return agent && (await readPermissions(transaction, [agentId])).get(agentId);
}

/** The agent as it is now, or undefined once it's disconnected. */
export async function findAgent(
  userId: string,
  agentId: string,
): Promise<AgentCaller | undefined> {
  const [found] = await db()
    .select({ agent: agents, pausedSince: pauses.since })
    .from(agents)
    .leftJoin(pauses, eq(pauses.userId, agents.userId))
    .where(connected(userId, agentId));
  if (!found) return undefined;
  const { agent, pausedSince } = found;
  const isWaiting = agent.allowedAt === null;
  const permissions = isWaiting
    ? undefined
    : (await readPermissions(db(), [agentId])).get(agentId);
  return {
    kind: "agent",
    userId,
    agentId,
    isWaiting,
    isPaused: pausedSince !== null,
    permissions: permissions ?? NOTHING,
    toolList: agent.toolList,
  };
}

/** Marks the agent as seen, and says what it may do now. Undefined when it was never here. */
export async function seeAgent(
  userId: string,
  clientId: string,
): Promise<AgentCaller | "disconnected" | undefined> {
  const [agent] = await db()
    .update(agents)
    .set({ lastSeenAt: new Date() })
    .where(and(eq(agents.userId, userId), eq(agents.clientId, clientId)))
    .returning({ id: agents.id });
  return agent && ((await findAgent(userId, agent.id)) ?? "disconnected");
}

/**
 * So nobody can fill the page. What's saved about one that waits goes with it:
 * its refused calls and, if the version before this one let it in, more.
 */
async function dropOldestWaiting(
  transaction: Transaction,
  userId: string,
): Promise<void> {
  const tooMany = await transaction
    .select({ id: agents.id })
    .from(agents)
    .where(
      and(
        eq(agents.userId, userId),
        isNull(agents.allowedAt),
        isNull(agents.disconnectedAt),
      ),
    )
    .orderBy(desc(agents.approvedAt))
    .offset(MOST_WAITING)
    .for("update");
  const ids = tooMany.map(({ id }) => id);
  if (ids.length === 0) return;
  for (const table of [activity, approvals, agentLevels]) {
    await transaction.delete(table).where(inArray(table.agentId, ids));
  }
  await transaction.delete(agents).where(inArray(agents.id, ids));
}

/**
 * For an agent that the owner just approved at Clerk. It waits until they
 * allow it here. Changes nothing for one that was here before.
 */
export async function addAgent(
  userId: string,
  identity: AgentIdentity,
): Promise<void> {
  await db().transaction(async (transaction) => {
    const added = await transaction
      .insert(agents)
      .values({ userId, ...identity })
      .onConflictDoNothing()
      .returning({ id: agents.id });
    if (added.length > 0) await dropOldestWaiting(transaction, userId);
  });
}

/**
 * Lets in an agent that waits, or that was disconnected, with these permissions
 * and none from before. Changes nothing for one that's in, so a second press doesn't either.
 * Returns its messages that ended with it, for `withdrawEmpty`.
 */
export async function allowAgent(
  userId: string,
  agentId: string,
  permissions: Permissions,
): Promise<OneRequest[]> {
  return db().transaction(async (transaction) => {
    const [agent] = await transaction
      .update(agents)
      .set({ allowedAt: new Date(), disconnectedAt: null })
      .where(
        and(
          one(userId, agentId),
          or(isNull(agents.allowedAt), isNotNull(agents.disconnectedAt)),
        ),
      )
      .returning({ id: agents.id });
    if (!agent) return [];
    // A version from before messages leaves them when it disconnects an agent.
    const ended = await cancelMessages(transaction, agentId);
    await replacePermissions(transaction, agentId, permissions);
    return ended;
  });
}

/** Changes what an agent that's in may do, one after the other. Returns its messages that ended with it. */
async function changeAll(
  userId: string,
  agentId: string,
  next: (permissions: Permissions) => Permissions,
): Promise<OneRequest[]> {
  return db().transaction(async (transaction) => {
    const now = await holdPermissions(transaction, userId, agentId);
    return now ? replacePermissions(transaction, agentId, next(now)) : [];
  });
}

/** Leaves everything else as it is. */
export const changePermissions = (
  userId: string,
  agentId: string,
  ...changes: readonly Change[]
) => changeAll(userId, agentId, (now) => change(now, ...changes));

/** Replaces all of it, whatever the owner chose before. */
export const resetPermissions = (
  userId: string,
  agentId: string,
  permissions: Permissions,
) => changeAll(userId, agentId, () => permissions);

/** Every agent that ever signed in, with what it may do. The last one that was let in comes first. */
export async function listAgents(userId: string) {
  const rows = await db()
    .select()
    .from(agents)
    .where(eq(agents.userId, userId))
    .orderBy(desc(agents.allowedAt), desc(agents.approvedAt));
  const permissions = await readPermissions(
    db(),
    rows.map(({ id }) => id),
  );
  return rows.map((agent) => ({
    ...agent,
    permissions: permissions.get(agent.id) ?? NOTHING,
  }));
}

/** The owner approved this agent, but its sign-in names another address, or none. */
export async function recordRefusal(
  userId: string,
  identity: AgentIdentity,
  issuedFor: string | null,
): Promise<void> {
  const refusal = { ...identity, issuedFor, lastTriedAt: new Date() };
  await db()
    .insert(refusedAgents)
    .values({ userId, ...refusal })
    .onConflictDoUpdate({
      target: [refusedAgents.userId, refusedAgents.clientId],
      set: refusal,
    });
}

export function listRefusals(userId: string) {
  return db()
    .select()
    .from(refusedAgents)
    .where(eq(refusedAgents.userId, userId))
    .orderBy(desc(refusedAgents.lastTriedAt));
}

export async function setToolList(
  userId: string,
  agentId: string,
  toolList: ToolList,
): Promise<void> {
  await db().update(agents).set({ toolList }).where(connected(userId, agentId));
}

/** Also keeps out one that still waits. Returns what only this agent asked the owner about, for `withdrawEmpty`. */
export async function disconnectAgent(
  userId: string,
  agentId: string,
): Promise<OneRequest[]> {
  return db().transaction(async (transaction) => {
    const now = new Date();
    const disconnected = await transaction
      .update(agents)
      .set({ disconnectedAt: now })
      .where(connected(userId, agentId))
      .returning({ id: agents.id });
    if (disconnected.length === 0) return [];
    await cancelRequests(transaction, agentId);
    return [
      ...(await cancelSuggestions(transaction, agentId)),
      ...(await cancelMessages(transaction, agentId)),
    ];
  });
}
