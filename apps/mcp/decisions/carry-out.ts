import { waitUntil } from "@vercel/functions";
import { somethingIsDue } from "../clock/tell";
import {
  type Decision,
  endDecision,
  listDue,
  markStuck,
  nextDue,
  noteProblem,
  readDecision,
  saveAnswer,
  startTry,
} from "../db/decisions";
import type { DecisionStatus } from "../db/schema/decisions";
import { notify } from "../notify/notify";
import { note } from "../server/note";
import { traceOf } from "../server/trace";
import { type Asked, type DecisionKind, NotAgain } from "./kind";
import { askedOf, inTime, kindNames, kindOf, problemOf } from "./kinds";

/**
 * Does what the owner said, until it worked, but not forever. It never decides
 * anything: each answer was saved in decide.ts, or is what was agreed for when
 * nobody answers in time.
 */

const MINUTE_MS = 60_000;
/** After each try that didn't work. With the first one, that's five tries in 17 hours. */
const WAITS_MS = [15, 60, 4 * 60, 12 * 60].map((each) => each * MINUTE_MS);
const MOST_TRIES = WAITS_MS.length + 1;
/** How many `clock` has carried out in one go. The others are next. */
const MOST_AT_ONCE = 10;

/** Throws when this version can't do it any more. Nothing happened then, so it isn't done. */
function mustHave<Do>(what: Do | undefined): Do {
  if (what !== undefined) return what;
  throw new NotAgain("Agent Tools can't do this any more.");
}

function doIt(
  kind: DecisionKind,
  { saved }: Decision,
  asked: Asked,
): Promise<void> {
  const { answer, words } = saved ?? {};
  if (answer === "yes") return mustHave(kind.yes?.bind(kind))(asked);
  if (answer === "no") return mustHave(kind.no?.bind(kind))(asked, words);
  if (answer === "late") return mustHave(kind.late?.bind(kind))(asked);
  return mustHave(kind.choose?.bind(kind))(asked, mustHave(words));
}

/** From now on it waits for the owner again. When they aren't here, they hear about it. */
async function getStuck(
  decision: Decision,
  problem: string,
  isOwnerHere: boolean,
): Promise<DecisionStatus> {
  const { userId, id, title } = decision;
  if ((await markStuck(decision, problem)) && !isOwnerHere) {
    notify(userId, async () => ({
      title,
      text: "This couldn't be carried out. Try again, or drop it.",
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
  const { userId, id } = before;
  const kind = kindOf(before);
  const statusNow = async () =>
    (await readDecision(userId, id))?.status ?? "gone";
  if (!kind) return statusNow();
  // From the start of this minute. The clock's looks come anywhere within
  // theirs, and one mustn't miss a try by a few seconds.
  const minute = Math.floor(now.getTime() / MINUTE_MS) * MINUTE_MS;
  const nextTry = (tries: number) =>
    new Date(minute + (WAITS_MS[tries - 1] ?? 15 * MINUTE_MS));

  // Counted, and the next one set, before anything happens.
  const decision = await startTry(before, now, nextTry);
  if (!decision) return statusNow();
  if (decision.tries > MOST_TRIES) {
    const problem = decision.problem ?? "The server stopped in the middle.";
    return getStuck(decision, problem, isOwnerHere);
  }
  try {
    const work = async () => doIt(kind, decision, askedOf(decision));
    await inTime(work());
  } catch (error) {
    const problem = problemOf(error, `A ${decision.kind}`);
    if (error instanceof NotAgain || decision.tries === MOST_TRIES) {
      return getStuck(decision, problem, isOwnerHere);
    }
    await noteProblem(decision, problem);
    // Nobody waits for that: it can take 4 seconds, and never throws.
    if (decision.nextTryAt) waitUntil(somethingIsDue(decision.nextTryAt));
    return "answered";
  }
  const status = decision.saved?.answer === "late" ? "late" : "done";
  // If that can't be saved, the next try notices that it's done already.
  await note(
    `that a ${decision.kind} is done`,
    async () => void (await endDecision(decision, "answered", status)),
    { tries: 3 },
  );
  return status;
}

/** One that nobody answered in time. What was agreed for then has as many tries as an answer. */
async function endLate(decision: Decision, now: Date): Promise<void> {
  if (!kindOf(decision)?.late) {
    await endDecision(decision, "waiting", "late");
    return;
  }
  if (await saveAnswer(decision, { answer: "late" }, now)) {
    await carryOut(decision, { now, isOwnerHere: false });
  }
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
        if (decision.status === "waiting") await endLate(decision, now);
        else await carryOut(decision, { now, isOwnerHere: false });
      } catch (error) {
        console.error(`A ${decision.kind} failed: ${traceOf(error)}`);
      }
    }),
  );
}

/** For `clock`: when an answer is tried again, or a time is over. */
export const nextTime = (): Promise<Date | null> => nextDue(kindNames());
