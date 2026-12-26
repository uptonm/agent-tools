import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Transaction } from "./agents";
import { db } from "./client";
import { hashOf } from "./hash";
import { machines } from "./schema/machines";

/** Tells our own tokens from Clerk's. The CLI makes them. */
export const isMachineToken = (token: string) => token.startsWith("atm_");

/** Finds the machine a token belongs to, unless it was revoked, and marks it as seen. */
export async function findMachine(token: string) {
  const [machine] = await db()
    .update(machines)
    .set({ lastSeenAt: new Date() })
    .where(
      and(eq(machines.tokenHash, hashOf(token)), isNull(machines.revokedAt)),
    )
    .returning({
      id: machines.id,
      userId: machines.userId,
      isHomeConnection: machines.isHomeConnection,
    });
  return machine;
}

/**
 * The owner's machines whose tokens have these hashes, while they work. For
 * the sign-ins that an agent says it can read: one that's somebody else's, or
 * signed out, is nothing that it could act as this owner with.
 */
export async function findWorking(
  database: Pick<ReturnType<typeof db>, "select">,
  userId: string,
  tokenHashes: readonly string[],
): Promise<{ id: string; name: string }[]> {
  if (tokenHashes.length === 0) return [];
  return database
    .select({ id: machines.id, name: machines.name })
    .from(machines)
    .where(
      and(
        inArray(machines.tokenHash, [...tokenHashes]),
        eq(machines.userId, userId),
        isNull(machines.revokedAt),
      ),
    )
    .orderBy(machines.createdAt, machines.id);
}

/** What a machine that asked to be connected said of itself, with the hash of the token that it made. */
export interface AskedMachine {
  name: string;
  system: string;
  tokenHash: string;
}

/**
 * A new sign-in that the owner allowed. `as` is what they said it is, on the
 * page where they connected it:
 *
 * - "owner" counts as them, with no limits.
 * - "homeConnection" is only good for Home Connection from the start.
 * - "unnamed" is signed out here from the start, so it never counts as them.
 *   What it may do is in `db/agents.ts`, which saves it as an agent's.
 */
export async function addMachine(
  transaction: Transaction,
  userId: string,
  asked: AskedMachine,
  as: "owner" | "homeConnection" | "unnamed",
): Promise<string> {
  const [added] = await transaction
    .insert(machines)
    .values({
      userId,
      ...asked,
      isHomeConnection: as === "homeConnection",
      revokedAt: as === "unnamed" ? new Date() : null,
    })
    .returning({ id: machines.id });
  if (!added) throw new Error("The machine wasn't saved.");
  return added.id;
}

/**
 * Signs out sign-ins of the owner's own on a machine of this name, for the
 * step that makes them count as "Unnamed": see `countAsUnnamed` in
 * `db/agents.ts`. Undefined, with nothing changed that stays, unless every one
 * of them is this owner's, on that machine, still counts as them, and isn't
 * Home Connection's. So what the owner saw on the page is what ends.
 *
 * Nothing ever takes `revoked_at` back. The version before this one knows
 * nothing of "Unnamed" and looks a token up here alone, so it sees a machine
 * that's signed out, and never the owner.
 */
export async function signOutToCount(
  transaction: Transaction,
  userId: string,
  name: string,
  ids: readonly string[],
): Promise<(AskedMachine & { id: string })[] | undefined> {
  if (ids.length === 0) return undefined;
  const ended = await transaction
    .update(machines)
    .set({ revokedAt: new Date() })
    .where(
      and(
        inArray(machines.id, [...ids]),
        eq(machines.userId, userId),
        eq(machines.name, name),
        isNull(machines.revokedAt),
        eq(machines.isHomeConnection, false),
      ),
    )
    .returning({
      id: machines.id,
      name: machines.name,
      system: machines.system,
      tokenHash: machines.tokenHash,
    });
  return ended.length === new Set(ids).size ? ended : undefined;
}

/** From now on, its sign-in is only good for Home Connection. Another sign-in on the same machine isn't touched. */
export async function limitToHomeConnection(id: string): Promise<void> {
  await db()
    .update(machines)
    .set({ isHomeConnection: true })
    .where(and(eq(machines.id, id), eq(machines.isHomeConnection, false)));
}

export function listMachines(userId: string) {
  return db()
    .select({
      id: machines.id,
      name: machines.name,
      system: machines.system,
      createdAt: machines.createdAt,
      lastSeenAt: machines.lastSeenAt,
      revokedAt: machines.revokedAt,
      isHomeConnection: machines.isHomeConnection,
    })
    .from(machines)
    .where(eq(machines.userId, userId))
    .orderBy(desc(machines.createdAt));
}

export async function revokeMachine(userId: string, id: string): Promise<void> {
  await db()
    .update(machines)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(machines.id, id),
        eq(machines.userId, userId),
        isNull(machines.revokedAt),
      ),
    );
}
