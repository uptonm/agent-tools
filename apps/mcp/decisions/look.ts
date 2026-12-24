import { createHash } from "node:crypto";
import {
  countOpen,
  type Decision,
  endDecision,
  listDecisions,
  readDecision,
} from "../db/decisions";
import type { Shown } from "./kind";
import { askedOf, inTime, kindNames, kindOf, problemOf } from "./kinds";

/** What the pages show of decisions. Nothing here answers one. */

const DAY_MS = 24 * 60 * 60_000;

/** Which buttons a decision has. */
export interface Buttons {
  readonly yes: boolean;
  /** One for each of `Shown.choices`. */
  readonly choose: boolean;
  readonly no: boolean;
  /** For one whose answer can't be carried out. */
  readonly tryAgain: boolean;
  readonly drop: boolean;
}

/** A decision as things are now. */
export interface LookedUp extends Decision {
  /** Undefined when it can't be shown now, or not any more. Then nobody can answer it either. */
  readonly shown: Shown | undefined;
  /** Stands for all of what the owner is shown. Their answer has to bring it back. */
  readonly seen: string | undefined;
  readonly can: Buttons;
}

const seenOf = ({ id }: Decision, shown: Shown): string =>
  createHash("sha256")
    .update(JSON.stringify([id, shown]))
    .digest("hex");

/** Looks up what a decision is about. When there's nothing left to decide, that ends it. */
export async function lookUp(decision: Decision): Promise<LookedUp> {
  const kind = kindOf(decision);
  const isWaiting = decision.status === "waiting";
  const isStuck = decision.status === "stuck" && kind !== undefined;
  let { status, problem } = decision;
  let shown: Shown | undefined;
  try {
    shown = kind && (await inTime(kind.show(askedOf(decision))));
    const isGone = kind !== undefined && !shown && isWaiting;
    // Unless the owner answered at this moment.
    if (isGone && (await endDecision(decision, "waiting", "gone"))) {
      status = "gone";
    }
  } catch (error) {
    // Why the answer didn't work says more.
    problem ??= problemOf(error, `Showing a ${decision.kind}`);
  }
  const open = isWaiting ? shown : undefined;
  return {
    ...decision,
    status,
    problem,
    shown,
    seen: open && seenOf(decision, open),
    can: {
      yes: open !== undefined && !open.choices && kind?.yes !== undefined,
      choose: open?.choices !== undefined && kind?.choose !== undefined,
      no: open !== undefined && kind?.no !== undefined,
      tryAgain: isStuck,
      drop: isStuck,
    },
  };
}

/** What waits for the owner, and what they answered that isn't carried out yet. Newest first. */
export async function listOpen(userId: string): Promise<LookedUp[]> {
  const open = await listDecisions(userId, kindNames(), [
    "waiting",
    "answered",
    "stuck",
  ]);
  const lookedUp = await Promise.all(open.map(lookUp));
  return lookedUp.filter(({ status }) => status !== "gone");
}

/** What ended in the last day, newest first. */
export const listOver = (userId: string): Promise<Decision[]> =>
  listDecisions(
    userId,
    kindNames(),
    ["done", "dropped", "late", "gone"],
    new Date(Date.now() - DAY_MS),
  );

/** How many need the owner. An answer that's still tried again doesn't. */
export const countWaiting = (userId: string): Promise<number> =>
  countOpen(userId, kindNames());

/** One of a kind that this version knows, open or over. */
export async function findDecision(
  userId: string,
  id: string,
): Promise<LookedUp | undefined> {
  const decision = await readDecision(userId, id);
  return decision && kindOf(decision) ? lookUp(decision) : undefined;
}
