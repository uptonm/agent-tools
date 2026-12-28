import { and, desc, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { agentIdentities } from "./agent-profiles";
import { db } from "./client";
import { agentAccessEvents, agents } from "./schema/agents";

type Event = typeof agentAccessEvents.$inferInsert;

export async function recordAgentAccess(
  transaction: Pick<ReturnType<typeof db>, "insert">,
  event: Pick<Event, "userId" | "agentId" | "kind" | "actorAgentId">,
) {
  await transaction.insert(agentAccessEvents).values(event);
}

const actor = alias(agents, "access_actor");

export async function listAgentAccess(
  userId: string,
  agentId?: string,
  permissionsOnly = false,
) {
  const events = agentAccessEvents;
  const rows = await db()
    .select({
      id: events.id,
      kind: events.kind,
      createdAt: events.createdAt,
      agentId: events.agentId,
      name: agents.name,
      actorId: events.actorAgentId,
      actor: actor.name,
      actorOrigin: actor.returnsTo,
    })
    .from(events)
    .innerJoin(
      agents,
      and(eq(agents.id, events.agentId), eq(agents.userId, userId)),
    )
    .leftJoin(
      actor,
      and(eq(actor.id, events.actorAgentId), eq(actor.userId, userId)),
    )
    .where(
      and(
        eq(events.userId, userId),
        agentId ? eq(events.agentId, agentId) : undefined,
        permissionsOnly
          ? inArray(events.kind, ["allowed", "permissions"])
          : undefined,
      ),
    )
    .orderBy(desc(events.createdAt), desc(events.id))
    .limit(permissionsOnly ? 1 : 5);
  const identities = await agentIdentities(
    userId,
    rows.flatMap(({ agentId, actorId }) => [agentId, actorId]),
  );
  return rows.map((row) => {
    const agent = identities.get(row.agentId);
    const actor = identities.get(row.actorId ?? "");
    return {
      ...row,
      name: agent?.name ?? row.name,
      actor: actor?.name ?? row.actor,
      actorPicture: actor?.picture,
    };
  });
}
