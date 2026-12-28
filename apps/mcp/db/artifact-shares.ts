import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "./client";
import { artifactShares as shares } from "./schema/artifact-shares";

export async function addArtifactShare(
  share: Omit<typeof shares.$inferInsert, "expiresAt">,
  minutes: number,
) {
  const [saved] = await db()
    .insert(shares)
    .values({
      ...share,
      expiresAt: sql`now() + ${minutes} * interval '1 minute'`,
    })
    .returning({ id: shares.id, expiresAt: shares.expiresAt });
  if (!saved) throw new Error("No artifact share was saved.");
  return saved;
}

export async function activeArtifactShare(id: string, tokenHash: string) {
  const [share] = await db()
    .select({
      userId: shares.userId,
      name: shares.name,
      version: shares.version,
    })
    .from(shares)
    .where(
      and(
        eq(shares.id, id),
        eq(shares.tokenHash, tokenHash),
        isNull(shares.revokedAt),
        sql`${shares.expiresAt} > now()`,
      ),
    );
  return share;
}

export async function ownedArtifactShare(
  userId: string,
  id: string,
  agentId?: string,
) {
  const [share] = await db()
    .select({
      name: shares.name,
      version: shares.version,
      revokedAt: shares.revokedAt,
    })
    .from(shares)
    .where(
      and(
        eq(shares.id, id),
        eq(shares.userId, userId),
        agentId ? eq(shares.agentId, agentId) : undefined,
      ),
    );
  return share;
}

export async function revokeArtifactShare(
  userId: string,
  id: string,
  agentId?: string,
) {
  await db()
    .update(shares)
    .set({ revokedAt: sql`now()` })
    .where(
      and(
        eq(shares.id, id),
        eq(shares.userId, userId),
        isNull(shares.revokedAt),
        agentId ? eq(shares.agentId, agentId) : undefined,
      ),
    );
}
