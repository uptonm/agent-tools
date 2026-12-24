import { waitUntil } from "@vercel/functions";
import { somethingIsDue } from "../clock/tell";
import {
  type Decision,
  endDecision,
  endUnanswered,
  listDue,
  markStuck,
  nextDue,
  noteProblem,
  readDecision,
  startTry,
} from "../db/decisions";
import type { DecisionStatus } from "../db/schema/decisions";
import { notify } from "../notify/notify";
import { note } from "../server/note";
import { traceOf } from "../server/trace";
import { inTime, problemOf } from "./failures";
import { type Asked, type DecisionKind, NotAgain } from "./kind";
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
const BROKE_OFF =
  "The last try broke off, so nobody knows if it worked. You can safely try again.";

/** Throws when this version can't do it any more. Nothing happened then, so it isn't done. */
function mustHave<Do>(what: Do | undefined): Do {
  if (what !== undefined) return what;
  throw new NotAgain("Agent Tools can't do this any more.");
}

async function doIt(
  kind: DecisionKind,
  { saved }: Decision,
  asked: Asked,
): Promise<void> {
  const { answer, words } = saved ?? {};
  if (answer === "yes") return mustHave(kind.yes?.bind(kind))(asked);
  if (answer === "no") return mustHave(kind.no?.bind(kind))(asked, words);
  // Most kinds have nothing to do then.
  if (answer === "late") return void (await kind.late?.(asked));
  if (answer === "drop") return void (await kind.dropped?.(asked));
  return mustHave(kind.choose?.bind(kind))(asked, mustHave(words));
}

function endOf({ saved }: Decision) {
  if (saved?.answer === "drop") return "dropped";
  return saved?.answer === "late" ? "late" : "done";
}

/** Nothing more happens after this. */
async function end(decision: Decision): Promise<DecisionStatus> {
  const status = endOf(decision);
  // If that can't be saved, the next try notices that it's done already.
  await note(
    `that a ${decision.kind} is ${status}`,
    async () => void (await endDecision(decision, "answered", status)),
    { tries: 3 },
  );
  return status;
}

/**
 * After the last try. From now on it waits for the owner again, and when they
 * aren't here, they hear about it. One that they dropped ends anyway: they
 * have decided that already, and would never get rid of it.
 */
async function giveUp(
  decision: Decision,
  problem: string,
  isOwnerHere: boolean,
): Promise<DecisionStatus> {
  const { userId, id, kind, title, saved } = decision;
  if (saved?.answer === "drop") {
    console.error(`A ${kind} is dropped, and \`dropped\` failed: ${id}`);
    return end(decision);
  }
  if ((await markStuck(decision, problem)) && !isOwnerHere) {
    notify(userId, async () => ({
      title,
      text: "This didn't finish. Try again, or drop it.",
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
  // Before the try, because this server can stop in the middle of it. Nobody
  // waits for that: it can take 4 seconds, and never throws.
  if (decision.nextTryAt) waitUntil(somethingIsDue(decision.nextTryAt));
  if (decision.tries > MOST_TRIES) {
    return giveUp(decision, BROKE_OFF, isOwnerHere);
  }
  try {
    const work = async () => doIt(kind, decision, askedOf(decision));
    await inTime(work());
  } catch (error) {
    const problem = problemOf(error, `A ${decision.kind}`);
    if (error instanceof NotAgain || decision.tries === MOST_TRIES) {
      return giveUp(decision, problem, isOwnerHere);
    }
    await noteProblem(decision, problem);
    return "answered";
  }
  return end(decision);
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
