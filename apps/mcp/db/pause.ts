import { eq } from "drizzle-orm";
import { db } from "./client";
import { pauses } from "./schema/agents";

/** Since when none of this user's agents may use anything. Undefined while they may. */
export async function readPause(userId: string): Promise<Date | undefined> {
  const [pause] = await db()
    .select({ since: pauses.since })
    .from(pauses)
    .where(eq(pauses.userId, userId));
  return pause?.since;
}

/** Counts from each agent's next call. Settings and requests stay as they are. */
export async function pauseAgents(userId: string): Promise<void> {
  await db().insert(pauses).values({ userId }).onConflictDoNothing();
}

export async function resumeAgents(userId: string): Promise<void> {
  await db().delete(pauses).where(eq(pauses.userId, userId));
}
