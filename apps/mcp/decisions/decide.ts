import { ToolError } from "@agent-tools/internal";
import {
  type Decision,
  endDecision,
  markStuck,
  readDecision,
  saveAnswer,
  startOver,
} from "../db/decisions";
import type { DecisionStatus } from "../db/schema/decisions";
import { carryOut } from "./carry-out";
import { askedOf, inTime, kindOf, problemOf } from "./kinds";
import { type LookedUp, lookUp } from "./look";

/**
 * The one place where the owner answers. Whoever calls this has checked that
 * it's them, with their own sign-in on a page. No tool may lead here, over MCP
 * or the CLI: a test sees to that.
 */

const LONGEST_SENTENCE = 2_000;

/** Where a decision is after the owner pressed something. */
export type Outcome =
  | DecisionStatus
  /** Nothing was saved, because it's no longer what the owner was shown. */
  | "changed";

/** What the owner pressed. */
export type Said =
  | { readonly answer: "yes" }
  | { readonly answer: "choice"; readonly choice: string }
  /** With a sentence for whoever asked, if they wrote one. */
  | { readonly answer: "no"; readonly why?: string };

async function mustFind(userId: string, id: string): Promise<Decision> {
  const decision = await readDecision(userId, id);
  if (decision && kindOf(decision)) return decision;
  throw new ToolError("not_found", "There is no such decision.");
}

/** What's saved with an answer besides which one it is. */
function wordsOf(said: Said): string | undefined {
  if (said.answer === "choice") return said.choice;
  if (said.answer === "yes") return undefined;
  const why = said.why?.trim();
  if (why && why.length > LONGEST_SENTENCE) {
    throw new ToolError(
      "invalid_input",
      `That's too long. There's room for ${LONGEST_SENTENCE.toLocaleString("en")} characters.`,
    );
  }
  return why || undefined;
}

/** Each answer by its name: what comes from a page can be anything. */
function isOffered({ can, shown }: LookedUp, said: Said): boolean {
  if (said.answer === "yes") return can.yes;
  if (said.answer === "no") return can.no;
  const isOne = shown?.choices?.some(({ value }) => value === said.choice);
  return said.answer === "choice" && can.choose && isOne === true;
}

/**
 * Saves the owner's answer to exactly what they were shown, and then carries
 * it out. `answered` means that it's saved, didn't work yet, and is tried again.
 */
export async function answer(
  userId: string,
  id: string,
  seen: string,
  said: Said,
): Promise<Outcome> {
  const decision = await mustFind(userId, id);
  if (decision.status !== "waiting") return decision.status;
  const now = new Date();
  // `clock` may not have noted it yet.
  if (decision.endsAt && decision.endsAt <= now) return "late";
  const words = wordsOf(said);
  const lookedUp = await lookUp(decision);
  if (lookedUp.status === "gone") return "gone";
  if (lookedUp.seen === undefined || lookedUp.seen !== seen) return "changed";
  if (!isOffered(lookedUp, said)) {
    throw new ToolError("invalid_input", "That isn't one of the answers.");
  }
  const version = lookedUp.shown?.version;
  const saved = { answer: said.answer, words, version };
  if (await saveAnswer(decision, saved, now)) {
    return carryOut(decision, { now, isOwnerHere: true });
  }
  return (await mustFind(userId, id)).status;
}

/** For one that got stuck: the same answer again, with as many tries as at first. */
export async function tryAgain(userId: string, id: string): Promise<Outcome> {
  const decision = await mustFind(userId, id);
  const now = new Date();
  if (await startOver(decision, now)) {
    return carryOut(decision, { now, isOwnerHere: true });
  }
  return (await mustFind(userId, id)).status;
}

/**
 * For one that got stuck: its answer isn't carried out any more. Its kind lets
 * go of it first. So when that breaks off, it's still there to be dropped.
 */
export async function drop(userId: string, id: string): Promise<Outcome> {
  const decision = await mustFind(userId, id);
  if (decision.status !== "stuck") return decision.status;
  const letGo = async () => kindOf(decision)?.dropped?.(askedOf(decision));
  try {
    await inTime(letGo());
    if (await endDecision(decision, "stuck", "dropped")) return "dropped";
  } catch (error) {
    const problem = problemOf(error, `Dropping a ${decision.kind}`);
    await markStuck(decision, problem, "stuck");
  }
  return (await mustFind(userId, id)).status;
}
