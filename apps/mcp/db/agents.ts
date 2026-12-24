import type { Service } from "@agent-tools/internal";
import { and, eq, isNull } from "drizzle-orm";
import type { AgentCaller } from "../auth/caller";
import type { Level, Levels } from "../may-call";
import { cancelRequests } from "./approvals";
import { db } from "./client";
import { agentLevels, agents } from "./schema";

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
    .select({ service: agentLevels.service, level: agentLevels.level })
    .from(agents)
    .leftJoin(agentLevels, eq(agentLevels.agentId, agents.id))
    .where(connected(userId, agentId));
  if (rows.length === 0) return undefined;
  const levels: Levels = new Map(
    rows.flatMap(({ service, level }) =>
      service && level ? [[service, level]] : [],
    ),
  );
  return { kind: "agent", userId, agentId, levels };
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
