import { waitUntil } from "@vercel/functions";
import { somethingIsDue } from "../clock/tell";
import {
  readDecision,
  saveDecision,
  type Transaction,
  withdrawDecision,
} from "../db/decisions";
import { notify } from "../notify/notify";
import { quoted } from "../notify/quoted";
import type { NewDecision } from "./kind";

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
  { kind, about, notice, named, endsAt }: NewDecision,
  save?: (transaction: Transaction, id: string) => Promise<void>,
): Promise<string> {
  const title =
    named === undefined
      ? notice.title
      : `${notice.title}: ${quoted(named, NAME_CHARACTERS)}`;
  const { id, isNew } = await saveDecision(
    userId,
    { kind, about, title, endsAt },
    save,
  );
  if (!isNew) return id;
  // Nobody waits for that: it can take 4 seconds, and never throws.
  if (endsAt) waitUntil(somethingIsDue(endsAt));
  notify(userId, async () => {
    const decision = await readDecision(userId, id);
    if (decision?.status !== "waiting") return undefined;
    const path = `/approvals/${id}`;
    return { ...notice, path, ...(endsAt && { endsAt }) };
  });
  return id;
}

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
