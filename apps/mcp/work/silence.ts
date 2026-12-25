import { waitUntil } from "@vercel/functions";
import { askedBy } from "../approvals/asked-by";
import { jobIsDue } from "../clock/tell";
import { hearAgents, openTries, type Try, unsettled } from "../db/work";

// When a claim runs out, and when Tasks next has something to do by itself.
// `quiet.ts` does it.

/** A claim runs out after this much silence. */
export const SILENCE_MS = 30 * 60_000;

/** The name of the job in `jobs.ts`. Never changes: the database knows it by that. */
export const QUIET_TASKS = "quiet-tasks";

/** More than anybody holds at once. */
export const MOST_OPEN = 200;

/**
 * When a try has been quiet for too long, as things are at `now`. An agent
 * that waits for the owner's answer to a request keeps its claim, and its 30
 * minutes start again when they answer, or when the request runs out.
 *
 * A decision that its task waits for will count the same way. Nothing asks
 * such a question yet.
 */
export async function quietAt({ taker, heardAt }: Try, now: Date) {
  const after = (time: Date) => new Date(time.getTime() + SILENCE_MS);
  if (!("agentId" in taker)) return after(heardAt);
  const { changedAt, waitsUntil } = await askedBy(taker.agentId, now);
  // Not before that one runs out. An answer brings this forward.
  if (waitsUntil) return after(waitsUntil);
  return after(changedAt && changedAt > heardAt ? changedAt : heardAt);
}

/**
 * When Tasks next has something to do by itself: now while Linear hasn't heard
 * how a try ended, and otherwise when the first claim runs out. It's the
 * earliest of all, so a holder that speaks up can't hide one that's quiet.
 */
export async function nextQuiet(now: Date): Promise<Date | null> {
  if ((await unsettled(1)).length > 0) return now;
  let next: Date | null = null;
  for (const tried of await openTries(MOST_OPEN)) {
    const at = await quietAt(tried, now);
    if (!next || at < next) next = at;
  }
  return next;
}

/**
 * Tells `clock` when that is, after anything that changes it: a claim, a word
 * from a holder, an end. The database is open then anyway, so `clock` never
 * has to wake it for a holder that speaks up. Never throws: without this, a
 * look finds it out, 6 hours later at most.
 */
export async function tellClock(now = new Date()): Promise<void> {
  try {
    const at = await nextQuiet(now);
    // The cache can take seconds, and nobody waits for it.
    waitUntil(jobIsDue(QUIET_TASKS, at));
  } catch {
    console.error("Tasks couldn't tell the clock when it's next due.");
  }
}

/**
 * The owner lets their agents go on after a pause. None of them could say
 * where it is meanwhile, so each one's 30 minutes start again.
 */
export async function goOnAfterPause(
  userId: string,
  now = new Date(),
): Promise<void> {
  await hearAgents(userId, now);
  await tellClock(now);
}
