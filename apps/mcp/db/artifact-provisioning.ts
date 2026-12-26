import { ToolError } from "@agent-tools/internal";
import { and, eq, lte, min, sql } from "drizzle-orm";
import { db } from "./client";
import { artifactProvisioning } from "./schema/artifact-provisioning";

export type ProvisioningAttempt = typeof artifactProvisioning.$inferInsert;

/** Serialize approved runs and recovery for the same Vercel project. */
export function holdArtifactProject<T>(
  projectId: string,
  run: () => Promise<T>,
): Promise<T> {
  return db().transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`artifacts/${projectId}`}, 0))`,
    );
    return run();
  });
}

export async function readProvisioning(projectId: string) {
  const [pending] = await db()
    .select()
    .from(artifactProvisioning)
    .where(eq(artifactProvisioning.projectId, projectId));
  return pending;
}

export async function hasArtifactCleanup(userId: string): Promise<boolean> {
  const [pending] = await db()
    .select({ projectId: artifactProvisioning.projectId })
    .from(artifactProvisioning)
    .where(eq(artifactProvisioning.userId, userId))
    .limit(1);
  return pending !== undefined;
}

/** Commit the recovery record before attempting a provider write. */
export async function startProvisioning(attempt: ProvisioningAttempt) {
  try {
    await db().insert(artifactProvisioning).values(attempt);
  } catch {
    throw new ToolError(
      "internal",
      "Agent Tools couldn't record the provisioning attempt. Nothing was created.",
    );
  }
}

export async function finishProvisioning({
  projectId,
  attemptId,
}: ProvisioningAttempt) {
  await db()
    .delete(artifactProvisioning)
    .where(
      and(
        eq(artifactProvisioning.projectId, projectId),
        eq(artifactProvisioning.attemptId, attemptId),
      ),
    );
}

export async function nextProvisioningCleanup() {
  const [next] = await db()
    .select({ at: min(artifactProvisioning.checkAfter) })
    .from(artifactProvisioning);
  return next?.at ?? null;
}

export async function dueProvisioning(now: Date) {
  return db()
    .select({ projectId: artifactProvisioning.projectId })
    .from(artifactProvisioning)
    .where(lte(artifactProvisioning.checkAfter, now));
}
