import { and, desc, eq, lt, sql } from "drizzle-orm";
import { db } from "./client";
import { activity, machines } from "./schema";

const KEPT_DAYS = 30;

/** Logs one call, and drops this user's calls that are past the limit. */
export async function recordCall(
  call: typeof activity.$inferInsert,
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

export function listCalls(userId: string) {
  return db()
    .select({
      id: activity.id,
      machine: machines.name,
      tool: activity.tool,
      errorMessage: activity.errorMessage,
      durationMs: activity.durationMs,
      createdAt: activity.createdAt,
    })
    .from(activity)
    .innerJoin(machines, eq(machines.id, activity.machineId))
    .where(eq(activity.userId, userId))
    .orderBy(desc(activity.createdAt))
    .limit(100);
}
