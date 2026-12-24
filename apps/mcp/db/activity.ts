import { and, desc, eq, lt, sql } from "drizzle-orm";
import { db } from "./client";
import { activity, agents, approvals, machines, type Via } from "./schema";

const KEPT_DAYS = 30;

/** Logs one call, and drops this user's calls that are past the limit. */
export async function recordCall(
  call: typeof activity.$inferInsert & { via: Via },
): Promise<void> {
  await db().insert(activity).values(call);
  await db()
    .delete(activity)
    .where(
      and(
        eq(activity.userId, call.userId),
        lt(
          activity.createdAt,
          sql`now() - make_interval(days => ${KEPT_DAYS})`,
        ),
      ),
    );
}

/** The last 100 calls, or the last 100 that came in one way. */
export function listCalls(userId: string, { via }: { via?: Via } = {}) {
  return db()
    .select({
      id: activity.id,
      machine: machines.name,
      agent: agents.name,
      agentReturnsTo: agents.returnsTo,
      via: activity.via,
      tool: activity.tool,
      errorCode: activity.errorCode,
      errorMessage: activity.errorMessage,
      approval: approvals.status,
      durationMs: activity.durationMs,
      createdAt: activity.createdAt,
    })
    .from(activity)
    .leftJoin(machines, eq(machines.id, activity.machineId))
    .leftJoin(agents, eq(agents.id, activity.agentId))
    .leftJoin(approvals, eq(approvals.id, activity.approvalId))
    .where(
      and(eq(activity.userId, userId), via ? eq(activity.via, via) : undefined),
    )
    .orderBy(desc(activity.createdAt))
    .limit(100);
}
