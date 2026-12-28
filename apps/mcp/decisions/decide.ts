import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { SaveDelegation } from "../db/approval-answers";
import {
  type Decision,
  endUnreadable,
  readDecision,
  readIfPossible,
  resumeStuck,
  saveAnswer,
} from "../db/decisions";
import type { DecisionStatus } from "../db/schema/decisions";
import { carryOut } from "./carry-out";
import { LONGEST_SENTENCE } from "./kind";
import { kindOf } from "./kinds";
import {
  type LookedUp,
  lookUp,
  statusOf,
  stillCounts,
  versionIn,
} from "./look";

/**
 * The one place where the owner answers. Whoever calls this has checked that
 * it's them on their page, or validated a delegated answer.
 */

/** Where a decision is after the owner pressed something. */
export type Outcome =
  | DecisionStatus
  /** Nothing was saved, because it's no longer what the owner was shown. */
  | "changed";

const NOT_OFFERED = "That isn't one of the answers.";
const NOT_NOW = "Nobody can tell right now what it is.";
const TOO_LONG = `That's too long. There's room for ${LONGEST_SENTENCE.toLocaleString("en")} characters.`;

const saidSchema = z.discriminatedUnion(
  "answer",
  [
    z.object({ answer: z.literal("yes") }),
    z.object({
      answer: z.literal("choice"),
      choice: z.string(NOT_OFFERED).min(1, NOT_OFFERED),
    }),
    /** With a sentence for whoever asked, if they wrote one. */
    z.object({
      answer: z.literal("no"),
      why: z
        .string("The sentence has to be text.")
        .trim()
        .max(LONGEST_SENTENCE, TOO_LONG)
        .optional(),
    }),
  ],
  NOT_OFFERED,
);

/** What the owner pressed. */
export type Said = z.input<typeof saidSchema>;

/** What comes from a page can be anything. */
function check(said: Said) {
  const { data, error } = saidSchema.safeParse(said);
  if (data) return data;
  throw new ToolError("invalid_input", error.issues[0]?.message ?? NOT_OFFERED);
}

/** What's saved with an answer besides which one it is. */
function wordsOf(said: Said): string | undefined {
  if (said.answer === "choice") return said.choice;
  return (said.answer === "no" && said.why) || undefined;
}

function mustHave<Found extends Pick<Decision, "kind">>(
  decision: Found | undefined,
): Found {
  if (decision && kindOf(decision)) return decision;
  throw new ToolError("not_found", "There is no such decision.");
}

const mustFind = async (userId: string, id: string): Promise<Decision> =>
  mustHave(await readDecision(userId, id));

function isOffered({ can, shown }: LookedUp, said: Said): boolean {
  if (said.answer !== "choice") return can[said.answer];
  const isOne = shown?.choices?.some(({ value }) => value === said.choice);
  return can.choose && isOne === true;
}

/**
 * Saves the owner's answer to what they were shown, and then carries it out.
 * `answered` means that it's saved, didn't work yet, and is tried again.
 *
 * It counts for exactly what they saw. If something else is there by now, only
 * its kind can say that it still does. Then it's saved with the version that
 * they saw, and never with the one that's there now. Throws when nobody can
 * tell, and then nothing is saved.
 */
export async function answer(
  userId: string,
  id: string,
  seen: string,
  pressed: Said,
  alongside?: SaveDelegation,
): Promise<Outcome> {
  const decision = await mustFind(userId, id);
  if (decision.status !== "waiting")
    return alongside ? "changed" : decision.status;
  if (alongside && kindOf(decision)?.ownerOnly)
    throw new ToolError(
      "not_allowed",
      "Only the owner can decide this request.",
    );
  const checked = check(pressed);
  const said =
    alongside && checked.answer === "no" && pressed.answer === "no"
      ? { ...checked, why: pressed.why }
      : checked;
  const lookedUp = await lookUp(decision);
  if (lookedUp.status !== "waiting")
    return alongside ? "changed" : lookedUp.status;
  if (lookedUp.seen === undefined) throw new ToolError("upstream", NOT_NOW);
  if (alongside && lookedUp.shown?.ownerOnly)
    throw new ToolError(
      "not_allowed",
      "Only the owner can decide this request.",
    );
  const isSame = lookedUp.seen === seen;
  if (isSame && !isOffered(lookedUp, said)) {
    throw new ToolError("invalid_input", NOT_OFFERED);
  }
  const version = isSame ? lookedUp.shown?.version : versionIn(seen);
  if (!isSame) {
    if (alongside) return "changed";
    if (version === undefined) return "changed";
    // Something changed that the version doesn't have in it, so its kind can't tell.
    if (version === lookedUp.shown?.version) return "changed";
    if (!(await stillCounts(decision, version, said))) return "changed";
  }
  // Only now: looking it up can take seconds, and its time can end meanwhile.
  const now = new Date();
  const context =
    isSame && kindOf(decision)?.keepHistory ? lookedUp.shown : undefined;
  const saved = { answer: said.answer, words: wordsOf(said), version, context };
  if (await saveAnswer(decision, saved, now, alongside)) {
    return carryOut(decision, { now, isOwnerHere: true });
  }
  return alongside ? "changed" : statusOf(await mustFind(userId, id));
}

/** Only one press gets a stuck one to go on, whichever button it was. */
async function goOn(decision: Decision, instead?: "drop"): Promise<Outcome> {
  const { userId, id } = decision;
  const now = new Date();
  if (await resumeStuck(decision, now, instead)) {
    return carryOut(decision, { now, isOwnerHere: true });
  }
  return statusOf(await mustFind(userId, id));
}

/** For one that got stuck: the same answer again, with as many tries as at first. Not when it's for something that isn't there any more. */
export async function tryAgain(userId: string, id: string): Promise<Outcome> {
  const decision = await mustFind(userId, id);
  if (decision.status !== "stuck") return statusOf(decision);
  const { can, isUnsure } = await lookUp(decision);
  if (isUnsure) throw new ToolError("upstream", NOT_NOW);
  if (!can.tryAgain) return "changed";
  return goOn(decision);
}

/**
 * For one that got stuck: from now on, its answer isn't carried out any more.
 * Its kind is told so, with as many tries as for an answer.
 */
export const drop = async (userId: string, id: string): Promise<Outcome> =>
  goOn(await mustFind(userId, id), "drop");

/**
 * For one that can't be read any more, wherever it is. Nothing of it is carried
 * out, and its kind isn't told: nobody knows if it's still about the same
 * thing. One that can be read is never dropped like this, because that would
 * end it without an answer.
 */
export async function dropUnreadable(
  userId: string,
  id: string,
): Promise<Outcome> {
  const decision = mustHave(await readIfPossible(userId, id));
  if (!decision.isUnreadable) return "changed";
  return (await endUnreadable(decision)) ? "dropped" : decision.status;
}
