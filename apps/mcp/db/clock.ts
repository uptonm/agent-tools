import { eq, isNull, lte, or } from "drizzle-orm";
import { db } from "./client";
import { jobs } from "./schema/clock";

/** Longer than a function lives: Vercel stops the one that looks after 5 minutes. */
const MINUTES_HELD = 10;

export interface HeldJob {
  readonly ranAt: Date | null;
  readonly failedAt: Date | null;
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
    .returning({ ranAt: jobs.ranAt, failedAt: jobs.failedAt });
  return held;
}

/** Gives a job back, with what came of its run. Without one, nothing else changes. */
export async function letGoOfJob(
  name: string,
  run?: { ranAt: Date } | { failedAt: Date },
): Promise<void> {
  const cameOfIt =
    run && ("ranAt" in run ? { ranAt: run.ranAt, failedAt: null } : run);
  await db()
    .update(jobs)
    .set({ heldUntil: null, ...cameOfIt })
    .where(eq(jobs.name, name));
}

/** When a job last ran to its end. Undefined for one that never did. */
export async function lastRunOf(name: string): Promise<Date | undefined> {
  const [job] = await db()
    .select({ ranAt: jobs.ranAt })
    .from(jobs)
    .where(eq(jobs.name, name));
  return job?.ranAt ?? undefined;
}
