import { and, eq, inArray } from "drizzle-orm";
import { db } from "./client";
import { type Needs, tasks } from "./schema/work";

export type { Needs };

/** What a task without a row has. */
export const NO_NEEDS: Needs = { columns: [], tools: [] };

/** What Agent Tools knows about a task, next to what Linear says. */
export interface KnownTask {
  readonly needs: Needs;
  /** Set when only this agent may take it. */
  readonly forAgentId: string | null;
}

export const UNKNOWN_TASK: KnownTask = { needs: NO_NEEDS, forAgentId: null };

/** What's known about these issues of this owner, by Linear's ID. One without a row isn't in it. */
export async function knownTasks(
  userId: string,
  issueIds: readonly string[],
): Promise<ReadonlyMap<string, KnownTask>> {
  if (issueIds.length === 0) return new Map();
  const rows = await db()
    .select()
    .from(tasks)
    .where(
      and(eq(tasks.userId, userId), inArray(tasks.issueId, [...issueIds])),
    );
  return new Map(
    rows.map(({ issueId, needs, forAgentId }) => [
      issueId,
      { needs, forAgentId },
    ]),
  );
}

/** Says what a task needs and whom it's for. Whatever was there before is replaced. */
export async function describeTask(
  userId: string,
  issueId: string,
  { needs, forAgentId }: KnownTask,
): Promise<void> {
  await db()
    .insert(tasks)
    .values({ userId, issueId, needs, forAgentId })
    .onConflictDoUpdate({
      target: [tasks.userId, tasks.issueId],
      set: { needs, forAgentId },
    });
}
