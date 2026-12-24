import { waitUntil } from "@vercel/functions";
import { somethingIsDue } from "../clock/tell";
import {
  type Decision,
  endAnswered,
  endUnanswered,
  listDue,
  markStuck,
  nextDue,
  noteProblem,
  type Problem,
  readDecision,
  type SavedEnding,
  startTry,
} from "../db/decisions";
import type { DecisionStatus } from "../db/schema/decisions";
import { notify } from "../notify/notify";
import { note } from "../server/note";
import { traceOf } from "../server/trace";
import { linkToGitHub } from "./ending";
import { inTime, ours, problemOf, TO_DO } from "./failures";
import { type Asked, type DecisionKind, type Ending, NotAgain } from "./kind";
import { askedOf, kindNames, kindOf } from "./kinds";

/**
 * Does what the owner said, until it worked, but not forever. It never decides
 * anything: each answer was saved in decide.ts, also that they drop one, or is
 * what was agreed for when nobody answers in time.
 */

const MINUTE_MS = 60_000;
/** After each try that didn't work. With the first one, that's five tries in 17 hours. */
const WAITS_MS = [15, 60, 4 * 60, 12 * 60].map((each) => each * MINUTE_MS);
const MOST_TRIES = WAITS_MS.length + 1;
/** How many `clock` has carried out in one go. The others are next. */
const MOST_AT_ONCE = 10;
/** The last try was counted, and never came back. */
const BROKE_OFF = ours("The last try broke off, so nobody knows if it worked.");

/** Throws when this version can't do it any more. Nothing happened then, so it isn't done. */
function mustHave<Do>(what: Do | undefined): Do {
  if (what !== undefined) return what;
  throw new NotAgain("Agent Tools can't do this any more.", "ours");
}

async function doIt(
  kind: DecisionKind,
  { saved }: Decision,
  asked: Asked,
): Promise<Ending | undefined> {
  const { answer, words } = saved ?? {};
  if (answer === "yes") return mustHave(kind.yes?.bind(kind))(asked);
  if (answer === "no") return mustHave(kind.no?.bind(kind))(asked, words);
  if (answer === "late" || answer === "drop") {
    // Most kinds have nothing to do then.
    await (answer === "late" ? kind.late?.(asked) : kind.dropped?.(asked));
    return undefined;
  }
  return mustHave(kind.choose?.bind(kind))(asked, mustHave(words));
}

function endOf({ saved }: Decision) {
  if (saved?.answer === "drop") return "dropped";
  return saved?.answer === "late" ? "late" : "done";
}

const statusNow = async ({
  userId,
  id,
}: Pick<Decision, "userId" | "id">): Promise<DecisionStatus> =>
  (await readDecision(userId, id))?.status ?? "gone";

/** What's kept of an ending. A link that isn't one to GitHub is its kind's mistake, and no reason to say nothing. */
function keptOf({ kind, id }: Decision, { line, link }: Ending): SavedEnding {
  const kept = linkToGitHub(link);
  if (link !== undefined && !kept) {
    console.error(`A ${kind} ended with a link to somewhere else: ${id}`);
  }
  return { line, link: kept };
}

/** Nothing more happens after this, unless the owner has dropped it meanwhile. */
async function end(
  decision: Decision,
  ending?: Ending,
): Promise<DecisionStatus> {
  const status = endOf(decision);
  // If that can't be saved, the next try notices that it's done already.
  let hasEnded = true;
  const kept = ending && keptOf(decision, ending);
  let left = 3;
  await note(
    `that a ${decision.kind} is ${status}`,
    async () => {
      left--;
      // The last time without its ending: whatever is wrong with that, the
      // answer has worked, and mustn't look as if it hadn't.
      const isWithout = left === 0 && kept !== undefined;
      if (isWithout) {
        console.error(
          `How a ${decision.kind} ended isn't kept: ${decision.id}`,
        );
      }
      hasEnded = await endAnswered(
        decision,
        status,
        isWithout ? undefined : kept,
      );
    },
    { tries: left },
  );
  return hasEnded ? status : statusNow(decision);
}

/**
 * After the last try. From now on it waits for the owner again, and when they
 * aren't here, they hear about it. One that they dropped ends anyway: they
 * have decided that already, and would never get rid of it.
 */
async function giveUp(
  decision: Decision,
  problem: Problem,
  isOwnerHere: boolean,
): Promise<DecisionStatus> {
  const { userId, id, kind, title, saved } = decision;
  if (saved?.answer === "drop") {
    console.error(`A ${kind} is dropped, and \`dropped\` failed: ${id}`);
    return end(decision);
  }
  if (!(await markStuck(decision, problem))) return statusNow(decision);
  if (!isOwnerHere) {
    notify(userId, async () => ({
      title: "This didn't finish",
      // An agent's words in it are in quotes.
      text: title,
      path: `/approvals/${id}`,
    }));
  }
  return "stuck";
}

/**
 * Makes one try at an answer, if it's time for one and nobody else is at it.
 * Returns where the decision is then. `answered` means that it's tried again.
 */
export async function carryOut(
  before: Pick<Decision, "userId" | "id" | "kind">,
  { now, isOwnerHere }: { now: Date; isOwnerHere: boolean },
): Promise<DecisionStatus> {
  const kind = kindOf(before);
  if (!kind) return statusNow(before);
  // From the start of this minute. The clock's looks come anywhere within
  // theirs, and one mustn't miss a try by a few seconds.
  const minute = Math.floor(now.getTime() / MINUTE_MS) * MINUTE_MS;
  const nextTry = (tries: number) =>
    new Date(minute + (WAITS_MS[tries - 1] ?? 15 * MINUTE_MS));

  // Counted, and the next one set, before anything happens.
  const decision = await startTry(before, now, nextTry);
  if (!decision) return statusNow(before);
  // Before the try, because this server can stop in the middle of it. Nobody
  // waits for that: it can take 4 seconds, and never throws.
  if (decision.nextTryAt) waitUntil(somethingIsDue(decision.nextTryAt));
  if (decision.tries > MOST_TRIES) {
    return giveUp(decision, BROKE_OFF, isOwnerHere);
  }
  let ending: Ending | undefined;
  try {
    const work = async () => doIt(kind, decision, askedOf(decision));
    ending = await inTime(work(), TO_DO);
  } catch (error) {
    const problem = problemOf(error, `A ${decision.kind}`);
    if (error instanceof NotAgain || decision.tries === MOST_TRIES) {
      return giveUp(decision, problem, isOwnerHere);
    }
    await noteProblem(decision, problem);
    return "answered";
  }
  return end(decision, ending);
}

/**
 * For `clock`: does what's due, and the rest at its next look. All at the same
 * time, because a job has 60 seconds. One that fails doesn't stop the others.
 */
export async function runDue(now: Date): Promise<void> {
  const due = await listDue(kindNames(), now, MOST_AT_ONCE);
  await Promise.all(
    due.map(async (decision) => {
      try {
        // Otherwise the owner answered at this moment, and that's carried out there.
        if (
          decision.status === "answered" ||
          (await endUnanswered(decision, now))
        ) {
          await carryOut(decision, { now, isOwnerHere: false });
        }
      } catch (error) {
        console.error(`A ${decision.kind} failed: ${traceOf(error)}`);
      }
    }),
  );
}

/** For `clock`: when an answer is tried again, or a time is over. */
export const nextTime = (): Promise<Date | null> => nextDue(kindNames());
