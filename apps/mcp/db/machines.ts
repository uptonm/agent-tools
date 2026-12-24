import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "./client";
import { machines } from "./schema";

/** Only the hash is stored, so reading the database doesn't give working tokens. */
const hashOf = (token: string) =>
  createHash("sha256").update(token).digest("hex");

/** Tells our own tokens from Clerk's. */
const PREFIX = "atm_";
export const isMachineToken = (token: string) => token.startsWith(PREFIX);

/** Returns the machine's token. This is the only time it can be seen. */
export async function addMachine(
  userId: string,
  machine: { name: string; system: string },
): Promise<string> {
  const token = `${PREFIX}${randomBytes(32).toString("base64url")}`;
  await db()
    .insert(machines)
    .values({ userId, tokenHash: hashOf(token), ...machine });
  return token;
}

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
