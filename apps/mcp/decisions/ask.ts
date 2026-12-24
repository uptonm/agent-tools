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

/** Longer than any agent's real name. */
const NAME_CHARACTERS = 40;

/**
 * What the parts of the site use that need the owner. It doesn't know the
 * kinds, because each of them imports this. What an answer does is in decide.ts.
 */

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
  { kind, about, notice, endsAt }: NewDecision,
  save?: (transaction: Transaction, id: string) => Promise<void>,
): Promise<string> {
  const { title, from } = notice;
  const { id, isNew } = await saveDecision(
    userId,
    { kind, about, title, endsAt },
    save,
  );
  if (!isNew) return id;
  if (endsAt) await somethingIsDue(endsAt);
  notify(userId, async () => {
    const decision = await readDecision(userId, id);
    if (decision?.status !== "waiting") return undefined;
    return {
      title,
      text: from
        ? `${quoted(from, NAME_CHARACTERS)} ${notice.text}`
        : notice.text,
      path: `/approvals/${id}`,
      ...(endsAt && { endsAt }),
    };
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
