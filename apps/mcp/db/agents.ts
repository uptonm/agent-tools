import { type Level, type PartId, partsOf } from "@agent-tools/internal";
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
import { defaultLevels, levelWithoutParts, lowest } from "../access/levels";
import { type Levels, mayCall } from "../access/may-call";
import type { ToolList } from "../access/tool-list";
import type { AgentCaller } from "../auth/caller";
import type { AgentIdentity } from "../auth/clerk";
import { toolboxes } from "../toolboxes";
import { cancelRequests } from "./approvals";
import { db } from "./client";
import { activity } from "./schema/activity";
import {
  agentLevels,
  agentPartLevels,
  agents,
  pauses,
  refusedAgents,
} from "./schema/agents";
import { approvals } from "./schema/approvals";
import { cancelSuggestions } from "./suggestions";

/** For each user. Only one that was approved at Clerk gets this far, so they're rarely more than one. */
const MOST_WAITING = 20;

const one = (userId: string, agentId: string) =>
  and(eq(agents.id, agentId), eq(agents.userId, userId));

const connected = (userId: string, agentId: string) =>
  and(one(userId, agentId), isNull(agents.disconnectedAt));

const allowed = (userId: string, agentId: string) =>
  and(connected(userId, agentId), isNotNull(agents.allowedAt));

type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];

/**
 * The version before parts may have served since a level was saved, during a
 * deploy or after a rollback. Where a service has another level there now, the
 * lowest counts. One that was changed there and changed back looks untouched.
 */
async function readLevels(
  database: Pick<Transaction, "select">,
  agentIds: string[],
): Promise<ReadonlyMap<string, Levels>> {
  const rows = await database
    .select({ saved: agentPartLevels, serviceLevel: agentLevels.level })
    .from(agentPartLevels)
    .leftJoin(
      agentLevels,
      and(
        eq(agentLevels.agentId, agentPartLevels.agentId),
        eq(
          agentLevels.service,
          sql`split_part(${agentPartLevels.part}, '/', 1)`,
        ),
      ),
    )
    .where(inArray(agentPartLevels.agentId, agentIds));
  const levels = new Map(
    agentIds.map((id) => [id, new Map<PartId, Level>()] as const),
  );
  for (const { saved, serviceLevel } of rows) {
    const isSame = serviceLevel === saved.serviceLevel;
    const level = isSame
      ? saved.level
      : lowest(saved.level, serviceLevel ?? "off");
    levels.get(saved.agentId)?.set(saved.part, level);
  }
  return levels;
}

/** Saves all of an agent's levels, and ends what it asked for and may no longer do. */
async function replaceLevels(
  transaction: Transaction,
  agentId: string,
  levels: Levels,
): Promise<void> {
  const access = { kind: "agent", isWaiting: false, levels } as const;
  const refused = toolboxes.flatMap((toolbox) =>
    toolbox.tools
      .filter((tool) => mayCall(access, toolbox, tool) === "refuse")
      .map(({ name }) => name),
  );
  const services = toolboxes.map((toolbox) => ({
    agentId,
    service: toolbox.service,
    level: levelWithoutParts(toolbox, levels),
  }));
  const parts = toolboxes.flatMap((toolbox) =>
    partsOf(toolbox).map(({ id }) => ({
      agentId,
      part: id,
      level: levels.get(id) ?? "off",
      serviceLevel: levelWithoutParts(toolbox, levels),
    })),
  );
  await cancelRequests(transaction, agentId, refused);
  await transaction
    .delete(agentPartLevels)
    .where(eq(agentPartLevels.agentId, agentId));
  await transaction.delete(agentLevels).where(eq(agentLevels.agentId, agentId));
  await transaction.insert(agentPartLevels).values(parts);
  await transaction.insert(agentLevels).values(services);
}

/**
 * What an agent may do now, or undefined once it's disconnected. Until the
 * transaction ends, nobody can change that.
 */
export async function holdLevels(
  transaction: Transaction,
  userId: string,
  agentId: string,
): Promise<Levels | undefined> {
  const [agent] = await transaction
    .select({ id: agents.id })
    .from(agents)
    .where(allowed(userId, agentId))
    .for("no key update");
  return agent && (await readLevels(transaction, [agentId])).get(agentId);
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
  const levels = isWaiting
    ? undefined
    : (await readLevels(db(), [agentId])).get(agentId);
  return {
    kind: "agent",
    userId,
    agentId,
    isWaiting,
    isPaused: pausedSince !== null,
    levels: levels ?? new Map(),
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
 * Lets in an agent that waits, or that was disconnected, with these levels and
 * none from before. Changes nothing for one that's in, so a second press doesn't either.
 */
export async function allowAgent(
  userId: string,
  agentId: string,
  levels: Levels = defaultLevels(),
): Promise<void> {
  await db().transaction(async (transaction) => {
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
    if (agent) await replaceLevels(transaction, agentId, levels);
  });
}

/** Changes the levels of an agent that's in, one change at a time. */
async function changeLevels(
  userId: string,
  agentId: string,
  change: (levels: Levels) => Levels,
): Promise<void> {
  await db().transaction(async (transaction) => {
    const levels = await holdLevels(transaction, userId, agentId);
    if (levels) await replaceLevels(transaction, agentId, change(levels));
  });
}

/** Leaves the other parts as they are. */
export const setLevels = (
  userId: string,
  agentId: string,
  changed: Iterable<readonly [PartId, Level]>,
) =>
  changeLevels(userId, agentId, (levels) => new Map([...levels, ...changed]));

/** Replaces all of them, whatever the owner chose before. */
export const resetLevels = (
  userId: string,
  agentId: string,
  levels: Levels = defaultLevels(),
) => changeLevels(userId, agentId, () => levels);

/** Every agent that ever signed in, with its levels. The last one that was let in comes first. */
export async function listAgents(userId: string) {
  const rows = await db()
    .select()
    .from(agents)
    .where(eq(agents.userId, userId))
    .orderBy(desc(agents.allowedAt), desc(agents.approvedAt));
  const levels = await readLevels(
    db(),
    rows.map(({ id }) => id),
  );
  return rows.map((agent) => ({
    ...agent,
    levels: levels.get(agent.id) ?? (new Map() as Levels),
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

/** Also keeps out one that still waits. */
export async function disconnectAgent(
  userId: string,
  agentId: string,
): Promise<void> {
  await db().transaction(async (transaction) => {
    const disconnected = await transaction
      .update(agents)
      .set({ disconnectedAt: new Date() })
      .where(connected(userId, agentId))
      .returning({ id: agents.id });
    if (disconnected.length === 0) return;
    await cancelRequests(transaction, agentId);
    await cancelSuggestions(transaction, agentId);
  });
}
