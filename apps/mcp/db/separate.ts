import { and, eq, inArray } from "drizzle-orm";
import type { Transaction } from "./agents";
import { db } from "./client";
import { machines } from "./schema/machines";
import { saidSeparate } from "./schema/sign-ins";

/**
 * The one file that reads and writes `said_separate`: the owner's word that
 * the agents on a machine are kept apart from them and from each other. It's
 * saved for each sign-in of their own that was on the machine when they said
 * it, so a sign-in that comes later isn't covered by it. It's about the agents
 * that were there then, too: it ends in the step that lets another one in.
 *
 * It only says what the page shows. Nothing may do more or less because of it.
 */

/** The owner's sign-ins that they said it for, and when. */
export function listSaidSeparate(userId: string) {
  return db()
    .select({ machineId: saidSeparate.machineId, saidAt: saidSeparate.saidAt })
    .from(saidSeparate)
    .where(eq(saidSeparate.userId, userId));
}

/** Saves the owner's word for these sign-ins of theirs. One that has it keeps the day when they said it. */
export async function saySeparate(
  userId: string,
  machineIds: readonly string[],
): Promise<void> {
  if (machineIds.length === 0) return;
  await db()
    .insert(saidSeparate)
    .values(machineIds.map((machineId) => ({ machineId, userId })))
    .onConflictDoNothing();
}

/**
 * Takes it back for a machine of this name, in the step that lets an agent in
 * there. The owner said it about the agents that the page showed, and this
 * one wasn't among them. So the machine is open again from the same moment as
 * the agent is in, whatever its CLI found, and the owner looks again.
 */
export async function forgetSeparateOn(
  transaction: Transaction,
  userId: string,
  machineName: string,
): Promise<void> {
  await transaction.delete(saidSeparate).where(
    and(
      eq(saidSeparate.userId, userId),
      inArray(
        saidSeparate.machineId,
        transaction
          .select({ id: machines.id })
          .from(machines)
          .where(
            and(eq(machines.userId, userId), eq(machines.name, machineName)),
          ),
      ),
    ),
  );
}

/** Takes it back because the owner said so. */
export async function takeBackSeparate(
  userId: string,
  machineIds: readonly string[],
): Promise<void> {
  if (machineIds.length === 0) return;
  await db()
    .delete(saidSeparate)
    .where(
      and(
        eq(saidSeparate.userId, userId),
        inArray(saidSeparate.machineId, [...machineIds]),
      ),
    );
}
