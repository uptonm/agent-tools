import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "./client";
import { hashOf } from "./hash";
import { machines } from "./schema";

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
    .returning({ id: machines.id, userId: machines.userId });
  return machine;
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
