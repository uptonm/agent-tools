import { eq } from "drizzle-orm";
import { db } from "./client";
import { pauses, signInPauses } from "./schema/agents";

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

export async function readSignInPause(
  userId: string,
): Promise<Date | undefined> {
  const [pause] = await db()
    .select({ since: signInPauses.since })
    .from(signInPauses)
    .where(eq(signInPauses.userId, userId));
  return pause?.since;
}

export async function setSignInPause(
  userId: string,
  paused: boolean,
): Promise<void> {
  if (paused) {
    await db().insert(signInPauses).values({ userId }).onConflictDoNothing();
  } else {
    await db().delete(signInPauses).where(eq(signInPauses.userId, userId));
  }
}
