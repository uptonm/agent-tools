import { ToolError } from "@agent-tools/internal";
import { findAgent } from "../db/agents";
import { readPause } from "../db/pause";
import {
  allHeld,
  isSignedOut,
  knownTasks,
  openTries,
  type Try,
  UNKNOWN_TASK,
  unsettled,
} from "../db/work";
import { couldTake, mayClaim } from "./could-take";
import {
  endDoneThere,
  endHeld,
  isDoneThere,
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

/**
 * Whether a holder couldn't have said where it is, so that its silence isn't
 * its doing: an agent while the owner has paused all of them, or one that may
 * no longer take tasks or do what this one needs, and a machine that's signed
 * out.
 */
async function couldNotSpeak({ userId, taker, issueId }: Try) {
  if ("machineId" in taker) return isSignedOut(taker.machineId);
  if ((await readPause(userId)) !== undefined) return true;
  const agent = await findAgent(userId, taker.agentId);
  if (!agent) return true;
  const asked = { agentId: taker.agentId, permissions: agent.permissions };
  const task = (await knownTasks(userId, [issueId])).get(issueId);
  return !mayClaim(asked) || !couldTake(asked, task ?? UNKNOWN_TASK);
}

/**
 * Takes a task back from a holder that nobody heard of for 30 minutes. False
 * when this one isn't quiet: then Linear wasn't asked.
 */
async function endIfQuiet(tried: Try, now: Date): Promise<boolean> {
  if ((await quietAt(tried, now)) > now) return false;
  // While Linear can't be reached, this throws, and the holder keeps its task.
  const issue = await issueOrNone(tried.userId, tried.issueId);
  if (!issue || !(isStillHeld(issue) || isDoneThere(issue))) {
    await stopChanged(tried, now);
    return true;
  }
  // Linear took its time. The owner may have answered meanwhile.
  if ((await quietAt(tried, now)) > now) return true;
  // Done in Linear, such as by a pull request that was merged: then it's done,
  // though its holder never said so.
  if (isDoneThere(issue)) {
    await endDoneThere(tried, now, tried.heardAt);
    return true;
  }
  // Silence that wasn't the holder's doing is no try. And the holder may have
  // spoken up: then this ends nothing.
  const ending = (await couldNotSpeak(tried)) ? "stopped" : "gone quiet";
  await endHeld(tried, issue, ending, now, { ifLastHeardAt: tried.heardAt });
  return true;
}

/**
 * Ends what went quiet among these, and settles what ended. Returns how many
 * of them failed, and whether anything was looked at in Linear at all.
 */
async function tidy(
  open: readonly Try[],
  ended: readonly Try[],
  now: Date,
): Promise<{ failed: number; hasLooked: boolean }> {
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
  // As many as fit, counted among those that are really quiet: one that waits
  // for the owner's answer keeps its task, and must not stand in front of
  // one that doesn't.
  let looked = 0;
  for (const tried of open) {
    if (looked >= MOST_AT_ONCE) break;
    if (tried.heardAt.getTime() > before) continue;
    await each(async () => {
      looked += 1;
      if (!(await endIfQuiet(tried, now))) looked -= 1;
    });
  }
  for (const tried of ended) {
    const { ending } = tried;
    if (ending) await each(() => settleTry(tried, ending, now));
  }
  return { failed, hasLooked: looked > 0 || ended.length > 0 };
}

/**
 * The job: ends what went quiet, and settles what ended, for every owner. One
 * that fails doesn't stop the others. It then throws, so that `clock` comes
 * back: in an hour, and less and less often while it keeps failing.
 */
export async function endQuiet(now: Date): Promise<void> {
  const { failed } = await tidy(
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
    const { hasLooked } = await tidy(await allHeld(userId), ended, now);
    // Whatever changed, or is left: `clock` hears when it's next due. Without
    // that, it would come for a try that this has just ended.
    if (hasLooked) await tellClock(now);
  } catch {
    console.error("Tasks couldn't look for quiet tries.");
  }
}
