import { ToolError } from "@agent-tools/internal";
import { askedBy } from "../approvals/asked-by";
import { openTries, type Try, unsettled } from "../db/work";
import { SILENCE_MS } from "./claims";
import {
  endHeld,
  isStillHeld,
  issueOrNone,
  settleTry,
  stopChanged,
} from "./held";

// What Tasks does by itself: it takes a task back from a holder that went
// quiet, and tells Linear how a try ended where that didn't work at once.

/** As many as fit into a job's minute. The rest waits for the next look. */
const MOST_AT_ONCE = 20;
/** More than anybody holds at once. */
const MOST_OPEN = 200;

/**
 * When a try has been quiet for too long, as things are at `now`. An agent
 * that waits for the owner's answer to a request keeps its claim, and its 30
 * minutes start again when they answer, or when the request runs out.
 *
 * A decision that its task waits for will count the same way. Nothing asks
 * such a question yet.
 */
async function quietAt({ taker, heardAt }: Try, now: Date): Promise<Date> {
  const after = (time: Date) => new Date(time.getTime() + SILENCE_MS);
  if (!("agentId" in taker)) return after(heardAt);
  const { changedAt, waitsUntil } = await askedBy(taker.agentId, now);
  // Not before that one runs out. An answer brings this forward.
  if (waitsUntil) return after(waitsUntil);
  return after(changedAt && changedAt > heardAt ? changedAt : heardAt);
}

/** When it next has something to do. */
export async function nextQuiet(now: Date): Promise<Date | null> {
  if ((await unsettled(1)).length > 0) return now;
  let next: Date | null = null;
  for (const tried of await openTries(MOST_OPEN)) {
    const at = await quietAt(tried, now);
    if (!next || at < next) next = at;
  }
  return next;
}

/** Takes a task back from a holder that nobody heard of for 30 minutes. */
async function endIfQuiet(tried: Try, now: Date): Promise<void> {
  if ((await quietAt(tried, now)) > now) return;
  // While Linear can't be reached, this throws, and the holder keeps its task.
  const issue = await issueOrNone(tried.userId, tried.issueId);
  if (!issue || !isStillHeld(issue)) return stopChanged(tried, now);
  // Linear took its time. The owner may have answered meanwhile.
  if ((await quietAt(tried, now)) > now) return;
  // And the holder may have spoken up: then this ends nothing.
  await endHeld(tried, issue, "gone quiet", now, {
    ifLastHeardAt: tried.heardAt,
  });
}

/**
 * Ends what went quiet, and settles what ended. One that fails doesn't stop
 * the others. It then throws, so that `clock` comes back in an hour.
 */
export async function endQuiet(now: Date): Promise<void> {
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
  const quiet = (await openTries(MOST_OPEN)).filter(
    ({ heardAt }) => heardAt.getTime() <= before,
  );
  for (const tried of quiet.slice(0, MOST_AT_ONCE)) {
    await each(() => endIfQuiet(tried, now));
  }
  for (const tried of await unsettled(MOST_AT_ONCE)) {
    const { ending } = tried;
    if (ending) await each(() => settleTry(tried, ending, now));
  }
  if (failed > 0) throw new Error(`${failed} tries are left for later.`);
}
