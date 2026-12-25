import { and, desc, eq, inArray, isNull } from "drizzle-orm";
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
