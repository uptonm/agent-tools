import { connectors } from "@agent-tools/catalog";
import type { Service } from "@agent-tools/internal";
import {
  and,
  countDistinct,
  desc,
  eq,
  gt,
  isNotNull,
  isNull,
} from "drizzle-orm";
import type { AgentCaller } from "../auth/caller";
import type { AgentIdentity } from "../auth/clerk";
import type { Level, Levels } from "../may-call";
import type { ToolList } from "../tool-list";
import { cancelRequests } from "./approvals";
import { db } from "./client";
import { agentLevels, agents, refusedAgents } from "./schema";

const connected = (userId: string, agentId: string) =>
  and(
    eq(agents.id, agentId),
    eq(agents.userId, userId),
    isNull(agents.disconnectedAt),
  );

/** The agent as it is now, or undefined once it's disconnected. */
export async function findAgent(
  userId: string,
  agentId: string,
): Promise<AgentCaller | undefined> {
  const rows = await db()
    .select({
      toolList: agents.toolList,
      service: agentLevels.service,
      level: agentLevels.level,
    })
    .from(agents)
    .leftJoin(agentLevels, eq(agentLevels.agentId, agents.id))
    .where(connected(userId, agentId));
  const [agent] = rows;
  if (!agent) return undefined;
  const levels: Levels = new Map(
    rows.flatMap(({ service, level }) =>
      service && level ? [[service, level]] : [],
    ),
  );
  return { kind: "agent", userId, agentId, levels, toolList: agent.toolList };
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

type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];

/** It may look at everything and change nothing, whatever it could do or asked for before. */
async function startOver(transaction: Transaction, agentId: string) {
  await cancelRequests(transaction, agentId);
  await transaction.delete(agentLevels).where(eq(agentLevels.agentId, agentId));
  await transaction.insert(agentLevels).values(
    connectors.map(({ service }) => ({
      agentId,
      service,
      level: "read" as const,
    })),
  );
}

/** For an agent that the owner just approved at Clerk. Changes nothing for one that was here before. */
export async function addAgent(
  userId: string,
  identity: AgentIdentity,
): Promise<void> {
  await db().transaction(async (transaction) => {
    const [added] = await transaction
      .insert(agents)
      .values({ userId, ...identity })
      .onConflictDoNothing()
      .returning({ id: agents.id });
    if (added) await startOver(transaction, added.id);
  });
}

/** Lets an agent back in that was disconnected. */
export async function letBackIn(
  userId: string,
  agentId: string,
): Promise<void> {
  await db().transaction(async (transaction) => {
    const [agent] = await transaction
      .update(agents)
      .set({ disconnectedAt: null, approvedAt: new Date() })
      .where(
        and(
          eq(agents.id, agentId),
          eq(agents.userId, userId),
          isNotNull(agents.disconnectedAt),
        ),
      )
      .returning({ id: agents.id });
    if (agent) await startOver(transaction, agent.id);
  });
}

/** Every agent that was ever let in, with its levels. */
export async function listAgents(userId: string) {
  const [rows, levels] = await Promise.all([
    db()
      .select()
      .from(agents)
      .where(eq(agents.userId, userId))
      .orderBy(desc(agents.approvedAt)),
    db()
      .select({
        agentId: agentLevels.agentId,
        service: agentLevels.service,
        level: agentLevels.level,
      })
      .from(agentLevels)
      .innerJoin(agents, eq(agents.id, agentLevels.agentId))
      .where(eq(agents.userId, userId)),
  ]);
  return rows.map((agent) => ({
    ...agent,
    levels: new Map(
      levels
        .filter(({ agentId }) => agentId === agent.id)
        .map(({ service, level }) => [service, level]),
    ) as Levels,
  }));
}

/** The names that agents at different addresses go by, whether they're still connected or not. */
export async function listSharedNames(userId: string): Promise<Set<string>> {
  const rows = await db()
    .select({ name: agents.name })
    .from(agents)
    .where(eq(agents.userId, userId))
    .groupBy(agents.name)
    .having(gt(countDistinct(agents.returnsTo), 1));
  return new Set(rows.map(({ name }) => name));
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

export async function setLevel(
  userId: string,
  agentId: string,
  service: Service,
  level: Level,
): Promise<void> {
  if (!(await findAgent(userId, agentId))) return;
  await db().transaction(async (transaction) => {
    await transaction
      .insert(agentLevels)
      .values({ agentId, service, level })
      .onConflictDoUpdate({
        target: [agentLevels.agentId, agentLevels.service],
        set: { level },
      });
    if (level === "off" || level === "read") {
      await cancelRequests(transaction, agentId, service);
    }
  });
}

export async function setToolList(
  userId: string,
  agentId: string,
  toolList: ToolList,
): Promise<void> {
  await db().update(agents).set({ toolList }).where(connected(userId, agentId));
}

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
    if (disconnected.length > 0) await cancelRequests(transaction, agentId);
  });
}
