import { and, eq, isNull, lte, or } from "drizzle-orm";
import { db } from "./client";
import { jobs } from "./schema/clock";

/** Longer than a function lives: Vercel stops the one that looks after 5 minutes. */
const MINUTES_HELD = 10;

export interface HeldJob {
  /** Until when this look has it. Giving it back takes this, so no look frees what another one holds. */
  readonly heldUntil: Date;
  /** Set while its last run failed. */
  readonly failedAt: Date | null;
  /** When it last ran to its end. Null for one that never did. */
  readonly ranAt: Date | null;
}

/**
 * Takes a job for one look, so that two looks at the same time don't both run
 * it. Undefined while another look holds it. If that one died, it's free again
 * after 10 minutes.
 */
export async function holdJob(
  name: string,
  now: Date,
): Promise<HeldJob | undefined> {
  const heldUntil = new Date(now.getTime() + MINUTES_HELD * 60_000);
  const [held] = await db()
    .insert(jobs)
    .values({ name, heldUntil })
    .onConflictDoUpdate({
      target: jobs.name,
      set: { heldUntil },
      setWhere: or(isNull(jobs.heldUntil), lte(jobs.heldUntil, now)),
    })
    .returning({ failedAt: jobs.failedAt, ranAt: jobs.ranAt });
  return held && { heldUntil, ...held };
}

/**
 * Gives a job back, with what came of its run. Without one, nothing else
 * changes. It does nothing when another look holds the job by now.
 */
export async function letGoOfJob(
  name: string,
  heldUntil: Date,
  run?: { ranAt: Date } | { failedAt: Date },
): Promise<void> {
  const cameOfIt =
    run && ("ranAt" in run ? { ranAt: run.ranAt, failedAt: null } : run);
  await db()
    .update(jobs)
    .set({ heldUntil: null, ...cameOfIt })
    .where(and(eq(jobs.name, name), eq(jobs.heldUntil, heldUntil)));
}

/** When a job last ran to its end. Undefined for one that never did. */
export async function lastRunOf(name: string): Promise<Date | undefined> {
  const [job] = await db()
    .select({ ranAt: jobs.ranAt })
    .from(jobs)
    .where(eq(jobs.name, name));
  return job?.ranAt ?? undefined;
}
