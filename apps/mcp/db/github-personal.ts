import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "./client";
import { approvals } from "./schema/approvals";
import {
  connections,
  githubPersonalTokens as tokens,
} from "./schema/connections";
import { openValues, sealValues } from "./sealed-values";

export const NOTIFICATIONS =
  "github_api_activity_list_repo_notifications_for_authenticated_user";
type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];

export async function cancelPersonalRequests(tx: Transaction, userId: string) {
  await tx
    .update(approvals)
    .set({
      status: "cancelled",
      encryptedInput: null,
      encryptedQuestion: null,
      changedAt: new Date(),
    })
    .where(
      and(
        eq(approvals.userId, userId),
        eq(approvals.service, "github"),
        eq(approvals.tool, NOTIFICATIONS),
        eq(approvals.status, "waiting"),
      ),
    );
}

export const tokenLabel = (userId: string, version: string) =>
  `${userId}/github/personalToken/${version}`;
const metadataLabel = (userId: string, version: string) =>
  `${userId}/github/personalMetadata/${version}`;

export async function personalVersion(userId: string) {
  const [row] = await db()
    .select({ version: tokens.version })
    .from(tokens)
    .where(eq(tokens.userId, userId));
  return row?.version;
}

export async function personalMetadata(userId: string) {
  const [row] = await db()
    .select({ version: tokens.version, metadata: tokens.encryptedMetadata })
    .from(tokens)
    .where(eq(tokens.userId, userId));
  if (!row) return;
  const { name, length, expiry } = openValues(
    metadataLabel(userId, row.version),
    row.metadata,
  );
  return { name, length, expiry, version: row.version };
}

export function expiryRange() {
  const today = new Date();
  const day = (offset: number) =>
    new Date(+today + offset * 86400000).toISOString().slice(0, 10);
  return { min: day(1), max: day(30) };
}

const input = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .refine((name) => !/gh[pousr]_|github_pat_/i.test(name)),
  token: z
    .string()
    .trim()
    .regex(/^ghp_[A-Za-z0-9]{36}$/),
  expiry: z.iso.date(),
});

/** Lock the installation even on first save. A stale form cannot overwrite a replacement. */
export async function changePersonalToken(
  userId: string,
  expected: string | undefined,
  values?: unknown,
) {
  const parsed = input.safeParse(values);
  const { min, max } = expiryRange();
  if (
    values !== undefined &&
    (!parsed.success || parsed.data.expiry < min || parsed.data.expiry > max)
  )
    return false;
  return db().transaction(async (tx) => {
    const [app] = await tx
      .select({ id: connections.userId })
      .from(connections)
      .where(
        and(eq(connections.userId, userId), eq(connections.service, "github")),
      )
      .for("update");
    if (!app) return false;
    const [saved] = await tx
      .select({ version: tokens.version })
      .from(tokens)
      .where(eq(tokens.userId, userId));
    if (saved?.version !== expected) return false;
    if (parsed.success) {
      const { name, token, expiry } = parsed.data;
      const version = randomUUID();
      const next = {
        version,
        encryptedToken: sealValues(tokenLabel(userId, version), { token }),
        encryptedMetadata: sealValues(metadataLabel(userId, version), {
          name,
          expiry,
          length: String(token.length),
        }),
      };
      await tx
        .insert(tokens)
        .values({ userId, ...next })
        .onConflictDoUpdate({ target: tokens.userId, set: next });
    } else {
      if (!saved) return false;
      await tx.delete(tokens).where(eq(tokens.userId, userId));
    }
    await cancelPersonalRequests(tx, userId);
    return true;
  });
}
