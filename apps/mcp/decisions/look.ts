import { createHash } from "node:crypto";
import {
  countOpen,
  type Decision,
  endDecision,
  listDecisions,
  readDecision,
} from "../db/decisions";
import type { DecisionStatus } from "../db/schema/decisions";
import { inTime, PATIENCE_TO_SHOW_MS, problemOf } from "./failures";
import type { Shown } from "./kind";
import { askedOf, kindNames, kindOf } from "./kinds";

/** What the pages show of decisions. Nothing here answers one. */

export type { Decision };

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

/** Where it is. `clock` may not have noted yet that its time is over. */
export const statusOf = ({ status, endsAt }: Decision): DecisionStatus =>
  status === "waiting" && endsAt && endsAt <= new Date() ? "late" : status;

/** Looks up what a decision is about, unless it's over. When there's nothing left to decide, that ends it. */
export async function lookUp(decision: Decision): Promise<LookedUp> {
  const kind = kindOf(decision);
  let { problem } = decision;
  let status = statusOf(decision);
  const isWaiting = status === "waiting";
  const isStuck = status === "stuck" && kind !== undefined;
  const isOpen = isWaiting || isStuck || status === "answered";
  let shown: Shown | undefined;
  try {
    const show = async () =>
      isOpen ? kind?.show(askedOf(decision)) : undefined;
    shown = await inTime(show(), PATIENCE_TO_SHOW_MS);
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

/** What needs the owner: it waits for an answer, or got stuck. By kind, as `decision-kinds.ts` has them, and newest first in each. */
export async function listWaiting(userId: string): Promise<LookedUp[]> {
  const kinds = kindNames();
  const open = await listDecisions(userId, kinds, ["waiting", "stuck"]);
  const lookedUp = await Promise.all(open.map(lookUp));
  return lookedUp
    .filter(({ status }) => status === "waiting" || status === "stuck")
    .sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind));
}

/** What the owner answered and isn't carried out yet, newest first. */
export async function listAnswered(userId: string): Promise<LookedUp[]> {
  const answered = await listDecisions(userId, kindNames(), ["answered"]);
  return Promise.all(answered.map(lookUp));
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
  countOpen(userId, kindNames(), new Date());

/** One of a kind that this version knows, open or over. */
export async function findDecision(
  userId: string,
  id: string,
): Promise<LookedUp | undefined> {
  const decision = await readDecision(userId, id);
  return decision && kindOf(decision) ? lookUp(decision) : undefined;
}

/** What its notification called it, for the page's own title. Looks nothing up, so nobody waits for that. */
export async function findTitle(
  userId: string,
  id: string,
): Promise<string | undefined> {
  const decision = await readDecision(userId, id);
  return decision && kindOf(decision) ? decision.title : undefined;
}
