import { seal, ToolError, unseal } from "@agent-tools/internal";
import { and, eq, isNull, lte, min, sql } from "drizzle-orm";
import { z } from "zod";
import { settings } from "../server/settings";
import { db } from "./client";
import { artifactProvisioning } from "./schema/artifact-provisioning";

export type ProvisioningAttempt = typeof artifactProvisioning.$inferInsert;

const attemptRow = ({ projectId, attemptId }: ProvisioningAttempt) =>
  and(
    eq(artifactProvisioning.projectId, projectId),
    eq(artifactProvisioning.attemptId, attemptId),
  );

const tokenLabel = ({
  userId,
  projectId,
  accountId,
  attemptId,
}: ProvisioningAttempt) =>
  `${userId}/artifacts/${projectId}/${accountId}/${attemptId}/token-id`;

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
export async function startProvisioning(
  attempt: ProvisioningAttempt,
  priorTokenIds: string[],
) {
  try {
    const encryptedPriorTokenIds = seal(
      settings().KEY_ENCRYPTION_KEY,
      `${tokenLabel(attempt)}/prior`,
      JSON.stringify(priorTokenIds),
    );
    await db()
      .insert(artifactProvisioning)
      .values({ ...attempt, encryptedPriorTokenIds });
  } catch {
    throw new ToolError(
      "internal",
      "Agent Tools couldn't record the provisioning attempt. Nothing was created.",
    );
  }
}

/** Write an empty receipt before using or revoking a new token. */
export async function rememberArtifactToken(
  attempt: ProvisioningAttempt,
  receipt: string,
  observedAt?: Date,
) {
  try {
    const encryptedTokenReceipt = seal(
      settings().KEY_ENCRYPTION_KEY,
      tokenLabel(attempt),
      receipt,
    );
    const [saved] = await db()
      .update(artifactProvisioning)
      .set({
        encryptedTokenReceipt,
        ...(observedAt && { cloudflareConnectedAt: observedAt }),
      })
      .where(
        and(
          attemptRow(attempt),
          isNull(artifactProvisioning.encryptedTokenReceipt),
          eq(artifactProvisioning.verified, false),
          eq(artifactProvisioning.revoked, false),
        ),
      )
      .returning({ projectId: artifactProvisioning.projectId });
    if (saved) return;
  } catch {
    // A database error may include request details. Surface only fixed text.
  }
  throw new ToolError(
    "internal",
    "Agent Tools couldn't record the artifact token for cleanup.",
  );
}

export function artifactTokenReceiptOf(attempt: ProvisioningAttempt) {
  if (attempt.encryptedTokenReceipt == null) return undefined;
  return unseal(
    settings().KEY_ENCRYPTION_KEY,
    tokenLabel(attempt),
    attempt.encryptedTokenReceipt,
  );
}

export function priorArtifactTokenIds(attempt: ProvisioningAttempt) {
  if (!attempt.encryptedPriorTokenIds)
    throw new ToolError(
      "internal",
      "The artifact cleanup journal has no record of the tokens listed before provisioning.",
    );
  const saved = unseal(
    settings().KEY_ENCRYPTION_KEY,
    `${tokenLabel(attempt)}/prior`,
    attempt.encryptedPriorTokenIds,
  );
  return new Set(z.array(z.string()).parse(JSON.parse(saved)));
}

export async function rememberArtifactObservation(
  attempt: ProvisioningAttempt,
  at: Date,
) {
  await db()
    .update(artifactProvisioning)
    .set({ cloudflareConnectedAt: at })
    .where(attemptRow(attempt));
}

export async function rememberArtifactRevocation(attempt: ProvisioningAttempt) {
  await db()
    .update(artifactProvisioning)
    .set({ revoked: true, encryptedTokenReceipt: null })
    .where(attemptRow(attempt));
}

export async function finishProvisioning(attempt: ProvisioningAttempt) {
  await db().delete(artifactProvisioning).where(attemptRow(attempt));
}

/** Preserve verified credentials even if the journal deletion's reply is lost. */
export async function completeProvisioning(attempt: ProvisioningAttempt) {
  let verifiedSaved = false;
  try {
    await db()
      .update(artifactProvisioning)
      .set({ verified: true, encryptedTokenReceipt: null })
      .where(attemptRow(attempt));
    verifiedSaved = true;
    await finishProvisioning(attempt);
  } catch {
    const pending = await readProvisioning(attempt.projectId).then(
      (row) => row ?? null,
      () => undefined,
    );
    if (pending === null) return;
    throw new ToolError(
      "upstream",
      verifiedSaved || pending?.verified
        ? "Vercel verified the artifact variables. Agent Tools will check the unfinished provisioning journal again."
        : "Agent Tools couldn't record the Vercel verification. Cleanup may undo this run. Ask for provisioning again if it does.",
    );
  }
}

export async function nextProvisioningCleanup() {
  const [next] = await db()
    .select({ at: min(artifactProvisioning.checkAfter) })
    .from(artifactProvisioning);
  return next?.at ?? null;
}

export async function dueProvisioning(now: Date) {
  return db()
    .select({
      projectId: artifactProvisioning.projectId,
      attemptId: artifactProvisioning.attemptId,
    })
    .from(artifactProvisioning)
    .where(lte(artifactProvisioning.checkAfter, now));
}
