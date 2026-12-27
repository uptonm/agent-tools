import { and, desc, eq, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { db } from "./client";
import { DRAIN_TIMEOUT_MS } from "./fleet";
import { type DrainReport, machineDrains } from "./schema/machines";

export type Drain = typeof machineDrains.$inferSelect;
export type { DrainReport, DrainThread } from "./schema/machines";

export function drainActivity(userId: string) {
  return db()
    .select()
    .from(machineDrains)
    .where(eq(machineDrains.userId, userId))
    .orderBy(desc(machineDrains.startedAt))
    .limit(100);
}

export async function latestDrain(userId: string, environment: string) {
  const [drain] = await db()
    .select()
    .from(machineDrains)
    .where(
      and(
        eq(machineDrains.userId, userId),
        eq(machineDrains.environment, environment),
      ),
    )
    .orderBy(desc(machineDrains.startedAt))
    .limit(1);
  return drain;
}

export function currentDrains(userId?: string) {
  return db()
    .select()
    .from(machineDrains)
    .where(
      and(
        userId === undefined ? undefined : eq(machineDrains.userId, userId),
        isNull(machineDrains.releasedAt),
      ),
    );
}

export function tidyDrains() {
  return db()
    .delete(machineDrains)
    .where(
      and(
        isNotNull(machineDrains.releasedAt),
        lt(machineDrains.startedAt, sql`now() - interval '30 days'`),
      ),
    );
}

/** A slow inventory cannot overwrite a newer one or a released drain. */
export async function saveProgress(drain: Drain, report: DrainReport) {
  const [updated] = await db()
    .update(machineDrains)
    .set({ report, revision: drain.revision + 1 })
    .where(
      and(
        eq(machineDrains.userId, drain.userId),
        eq(machineDrains.id, drain.id),
        eq(machineDrains.revision, drain.revision),
        isNull(machineDrains.releasedAt),
      ),
    )
    .returning();
  return updated;
}

export function progressOf(
  { report, startedAt, releasedAt }: Drain,
  now = Date.now(),
) {
  const threads = report?.threads ?? [];
  const running = threads.filter(
    (thread) => thread.state === "running" || thread.state === "unresolved",
  );
  const unavailable = report?.unavailable ?? true;
  const zero = !unavailable && running.length === 0;
  const timedOut =
    !zero &&
    (releasedAt?.getTime() ?? now) - startedAt.getTime() >= DRAIN_TIMEOUT_MS;
  return { zero, timedOut, running, unavailable };
}
