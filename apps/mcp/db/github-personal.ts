import { randomUUID } from "node:crypto";
import { personalNames } from "@agent-tools/github/personal";
import {
  type GitHubTokenObservation,
  githubTokenObservation,
} from "@agent-tools/internal";
import { and, eq, inArray } from "drizzle-orm";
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
        inArray(approvals.tool, [...personalNames]),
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
  const { name, length, expiry, observation } = openValues(
    metadataLabel(userId, row.version),
    row.metadata,
  );
  const observed = githubTokenObservation.safeParse(observation).data;
  return {
    name,
    length,
    expiry: expiry ?? null,
    version: row.version,
    ...(observed && { observation: observed }),
  };
}

/** Only the result of using this exact token can change its credential status. */
export async function observePersonalToken(
  userId: string,
  version: string,
  observation: GitHubTokenObservation,
) {
  const current = await personalMetadata(userId);
  if (
    !current ||
    current.version !== version ||
    current.observation === observation
  )
    return;
  const { name, length, expiry } = current;
  if (!name || !length) return;
  await db()
    .update(tokens)
    .set({
      encryptedMetadata: sealValues(metadataLabel(userId, version), {
        name,
        length,
        ...(expiry !== null && { expiry }),
        observation,
      }),
    })
    .where(and(eq(tokens.userId, userId), eq(tokens.version, version)));
}

export function expiryRange() {
  const today = new Date();
  const day = (offset: number) =>
    new Date(+today + offset * 86400000).toISOString().slice(0, 10);
  return { min: day(1), max: day(30) };
}

export function personalTokenExpired(expiry: string | null) {
  return expiry !== null && !(Date.parse(expiry) > Date.now());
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
  expiry: z.iso
    .date()
    .nullish()
    .refine((expiry) => {
      if (expiry == null) return true;
      const { min, max } = expiryRange();
      return expiry >= min && expiry <= max;
    }),
});

/** Lock the installation even on first save. A stale form cannot overwrite a replacement. */
export async function changePersonalToken(
  userId: string,
  expected: string | undefined,
  values?: unknown,
) {
  const parsed = input.safeParse(values);
  if (values !== undefined && !parsed.success) return false;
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
          ...(expiry != null && { expiry }),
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
