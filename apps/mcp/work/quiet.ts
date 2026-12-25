import { ToolError } from "@agent-tools/internal";
import { readPause } from "../db/pause";
import { allHeld, openTries, type Try, unsettled } from "../db/work";
import {
  endHeld,
  isStillHeld,
  issueOrNone,
  settleTry,
  stopChanged,
} from "./held";
import {
  MOST_OPEN,
  nextQuiet,
  QUIET_TASKS,
  quietAt,
  SILENCE_MS,
  tellClock,
} from "./silence";

// What Tasks does by itself: it takes a task back from a holder that went
// quiet, and tells Linear how a try ended where that didn't work at once.

export { nextQuiet, QUIET_TASKS };

/** As many as fit into a job's minute. The rest waits for the next look. */
const MOST_AT_ONCE = 20;

/** Takes a task back from a holder that nobody heard of for 30 minutes. */
async function endIfQuiet(tried: Try, now: Date): Promise<void> {
  if ((await quietAt(tried, now)) > now) return;
  // While Linear can't be reached, this throws, and the holder keeps its task.
  const issue = await issueOrNone(tried.userId, tried.issueId);
  if (!issue || !isStillHeld(issue)) return stopChanged(tried, now);
  // Linear took its time. The owner may have answered meanwhile.
  if ((await quietAt(tried, now)) > now) return;
  // While the owner has paused all agents, none can say where it is. So that's
  // not its doing, and no try.
  const isPaused =
    "agentId" in tried.taker && (await readPause(tried.userId)) !== undefined;
  // And the holder may have spoken up: then this ends nothing.
  await endHeld(tried, issue, isPaused ? "stopped" : "gone quiet", now, {
    ifLastHeardAt: tried.heardAt,
  });
}

/** Ends what went quiet among these, and settles what ended. Returns how many of them failed. */
async function tidy(
  open: readonly Try[],
  ended: readonly Try[],
  now: Date,
): Promise<number> {
  let failed = 0;
  const each = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch (error) {
      // Linear's own words can name an issue, so only what kind it was.
      const code = error instanceof ToolError ? error.code : "unexpected";
      console.error(`Tasks: a try wasn't ended or settled. Error: ${code}.`);
      failed += 1;
    }
  };
  const before = now.getTime() - SILENCE_MS;
  const quiet = open.filter(({ heardAt }) => heardAt.getTime() <= before);
  for (const tried of quiet.slice(0, MOST_AT_ONCE)) {
    await each(() => endIfQuiet(tried, now));
  }
  for (const tried of ended) {
    const { ending } = tried;
    if (ending) await each(() => settleTry(tried, ending, now));
  }
  return failed;
}

/**
 * The job: ends what went quiet, and settles what ended, for every owner. One
 * that fails doesn't stop the others. It then throws, so that `clock` comes
 * back in an hour.
 */
export async function endQuiet(now: Date): Promise<void> {
  const failed = await tidy(
    await openTries(MOST_OPEN),
    await unsettled(MOST_AT_ONCE),
    now,
  );
  if (failed > 0) throw new Error(`${failed} tries are left for later.`);
}

/**
 * The same for one owner, before anybody looks at their tasks: who lists
 * them, takes one, or opens the page. So a task comes back as soon as somebody
 * could want it, and not only when `clock` next looks. Never throws: what
 * fails here is left for the job.
 */
export async function endQuietOf(userId: string, now: Date): Promise<void> {
  try {
    const ended = await unsettled(MOST_AT_ONCE, { userId });
    const failed = await tidy(await allHeld(userId), ended, now);
    // Whatever changed, or is left: `clock` hears when it's next due.
    if (failed > 0 || ended.length > 0) await tellClock(now);
  } catch {
    console.error("Tasks couldn't look for quiet tries.");
  }
}
