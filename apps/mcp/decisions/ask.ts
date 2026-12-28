import { waitUntil } from "@vercel/functions";
import { somethingIsDue } from "../clock/tell";
import {
  hasUnfinished,
  readDecision,
  recordDecision,
  saveDecision,
  saveDecisionIn,
  type Transaction,
  withdrawDecision,
  withdrawDecisionsFrom,
  withdrawDecisionsTo,
} from "../db/decisions";
import { notify } from "../notify/notify";
import { quoted } from "../notify/quoted";
import type { NewDecision, Shown } from "./kind";

export { lastAnswerAt, waitingAbout } from "../db/decisions";

/**
 * What the parts of the site use that need the owner. It doesn't know the
 * kinds, because each of them imports this. What an answer does is in decide.ts.
 */

/** Longer than most names. */
const NAME_CHARACTERS = 60;

/**
 * Puts something in front of the owner, and returns the decision's ID. While
 * one about the same thing waits for an answer, this changes nothing and
 * returns that one. One that's being carried out, or got stuck, is no question
 * any more, so there can be a new one next to it.
 *
 * `save` is for the module's own rows: they're saved together with a new
 * decision, or neither is. How many an agent may have open is for the module to say.
 */
export async function ask(
  userId: string,
  decision: NewDecision,
  save?: (transaction: Transaction, id: string) => Promise<void>,
): Promise<string> {
  const saved = await saveDecision(userId, toSave(decision), save);
  if (saved.isNew) tell(userId, decision, saved.id);
  return saved.id;
}

/**
 * The same, as a part of the module's own transaction. It returns what tells
 * the owner, for after that: before, there's nothing yet that they could open.
 */
export async function askIn(
  transaction: Transaction,
  userId: string,
  decision: NewDecision,
): Promise<() => void> {
  const saved = await saveDecisionIn(transaction, userId, toSave(decision));
  return () => {
    if (saved.isNew) tell(userId, decision, saved.id);
  };
}

export function toSave({
  kind,
  about,
  notice,
  named,
  endsAt,
  askedBy,
  context,
}: NewDecision) {
  const title =
    named === undefined
      ? notice.title
      : `${notice.title}: ${quoted(named, NAME_CHARACTERS)}`;
  return { kind, about, title, endsAt, askedBy, context };
}

export function tell(
  userId: string,
  { notice, endsAt }: NewDecision,
  id: string,
) {
  // Nobody waits for that: it can take 4 seconds, and never throws.
  if (endsAt) waitUntil(somethingIsDue(endsAt));
  notify(userId, async () => {
    const decision = await readDecision(userId, id);
    if (decision?.status !== "waiting") return undefined;
    const path = `/approvals/${id}`;
    return {
      ...notice,
      agentId:
        notice.agentId ??
        (decision.askedBy && "agentId" in decision.askedBy
          ? decision.askedBy.agentId
          : undefined),
      reason: notice.reason ?? "approval",
      path,
      ...(endsAt && { endsAt }),
    };
  });
}

/** Adds to Decided in the same transaction as the module's update. */
export function record(
  userId: string,
  {
    kind,
    about,
    shown,
    replaces,
    accepted,
  }: {
    kind: string;
    about: string;
    shown: Shown;
    replaces?: string | undefined;
    accepted?: true;
  },
  save: (transaction: Transaction, id: string) => Promise<boolean>,
): Promise<string | undefined> {
  return recordDecision(
    userId,
    {
      kind,
      about,
      title: shown.title,
      context: shown,
      replaces,
      acceptedVersion: accepted ? shown.version : undefined,
    },
    save,
  );
}

/**
 * Whether a decision about this isn't over yet: it waits for the owner, their
 * answer is still being carried out, or that got stuck. `ask` only knows the
 * first of them. For a module that would otherwise ask again about something
 * the owner has just answered.
 */
export const isUnfinished = (
  userId: string,
  kind: string,
  about: string,
): Promise<boolean> => hasUnfinished(userId, kind, about);

/**
 * Takes a decision away, because there's nothing left to decide. An answer
 * that's being carried out goes on. With a transaction, it's part of that.
 */
export const withdraw = (
  userId: string,
  kind: string,
  about: string,
  transaction?: Transaction,
): Promise<void> => withdrawDecision(userId, kind, about, transaction);

/** The same for all of a kind whose `about` begins like this: a module that puts more than an ID there, after a space. */
export const withdrawFrom = (
  userId: string,
  kind: string,
  begins: string,
): Promise<void> => withdrawDecisionsFrom(userId, kind, begins);

/** The same for all of a kind whose `about` ends like this. */
export const withdrawTo = (
  userId: string,
  kind: string,
  ends: string,
): Promise<void> => withdrawDecisionsTo(userId, kind, ends);
