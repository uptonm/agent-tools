import { and, count, desc, eq, gt, isNull, lt, max, sql } from "drizzle-orm";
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

/** What one agent did in the last seven days. A call that only asked for approval isn't one yet. */
export async function countWeek(userId: string, agentId: string) {
  const weekAgo = sql`now() - interval '7 days'`;
  const [calls, [requests]] = await Promise.all([
    db().$count(
      activity,
      and(
        eq(activity.userId, userId),
        eq(activity.agentId, agentId),
        gt(activity.createdAt, weekAgo),
        sql`${activity.errorCode} is distinct from 'approval_required'`,
      ),
    ),
    db()
      .select({
        asked: count(),
        denied:
          sql`count(*) filter (where ${approvals.status} = 'denied')`.mapWith(
            Number,
          ),
      })
      .from(approvals)
      .where(
        and(
          eq(approvals.userId, userId),
          eq(approvals.agentId, agentId),
          gt(approvals.createdAt, weekAgo),
        ),
      ),
  ]);
  return { calls, asked: requests?.asked ?? 0, denied: requests?.denied ?? 0 };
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
      approvalId: activity.approvalId,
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

/** When each tool last worked, the newest first. One that isn't here didn't in the days that are kept. */
export async function listLastCalls(
  userId: string,
): Promise<{ tool: string; lastAt: Date }[]> {
  const lastAt = max(activity.createdAt);
  const rows = await db()
    .select({ tool: activity.tool, lastAt })
    .from(activity)
    .where(and(eq(activity.userId, userId), isNull(activity.errorCode)))
    .groupBy(activity.tool)
    .orderBy(desc(lastAt));
  return rows.flatMap(({ tool, lastAt }) => (lastAt ? [{ tool, lastAt }] : []));
}
