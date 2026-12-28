import { randomUUID } from "node:crypto";
import { verifyPersonalToken } from "@agent-tools/github/client";
import { personalNames } from "@agent-tools/github/personal";
import {
  GITHUB_PAT_SCOPES,
  type GitHubTokenObservation,
  githubTokenObservation,
} from "@agent-tools/internal";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { appSetting } from "../server/settings";
import { db } from "./client";
import { connectionSnapshot } from "./connections";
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
  const { name, length, expiry, scopes, observation } = openValues(
    metadataLabel(userId, row.version),
    row.metadata,
  );
  const observed = githubTokenObservation.safeParse(observation).data;
  return {
    name,
    length,
    expiry: expiry ?? null,
    scopes: scopes === GITHUB_PAT_SCOPES ? scopes : undefined,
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
  const { name, length, expiry, scopes } = current;
  if (!name || !length) return;
  await db()
    .update(tokens)
    .set({
      encryptedMetadata: sealValues(metadataLabel(userId, version), {
        name,
        length,
        ...(expiry !== null && { expiry }),
        ...(scopes && { scopes }),
        observation,
      }),
    })
    .where(and(eq(tokens.userId, userId), eq(tokens.version, version)));
}

export function personalTokenExpired(expiry: string | null) {
  return expiry !== null && !(Date.parse(expiry) > Date.now());
}

const input = z.strictObject({
  token: z
    .string()
    .trim()
    .regex(/^ghp_[A-Za-z0-9]{36}$/),
});

/** Lock the installation even on first save. A stale form cannot overwrite a replacement. */
export async function changePersonalToken(
  userId: string,
  expected: string | undefined,
  values?: unknown,
) {
  const parsed = input.safeParse(values);
  if (values !== undefined && !parsed.success) return false;
  const snapshot = parsed.success
    ? await connectionSnapshot(userId, "github")
    : undefined;
  let metadata: { expiry: string | null; scopes: string } | undefined;
  if (parsed.success) {
    const installationId = snapshot?.values.installationId;
    const appId = appSetting("GITHUB_APP_ID");
    const privateKey = appSetting("GITHUB_PRIVATE_KEY");
    if (!installationId || !appId || !privateKey) return false;
    const result = await verifyPersonalToken(
      { appId, privateKey },
      installationId,
      parsed.data.token,
    ).catch(() => false as const);
    if (!result || typeof result === "string") return result;
    metadata = result;
  }
  return db().transaction(async (tx) => {
    const [app] = await tx
      .select({ sealed: connections.encryptedValues })
      .from(connections)
      .where(
        and(eq(connections.userId, userId), eq(connections.service, "github")),
      )
      .for("update");
    if (!app || (snapshot && snapshot.sealed !== app.sealed)) return false;
    const [saved] = await tx
      .select({ version: tokens.version })
      .from(tokens)
      .where(eq(tokens.userId, userId));
    if (saved?.version !== expected) return false;
    if (parsed.success) {
      if (!metadata || personalTokenExpired(metadata.expiry)) return false;
      const { token } = parsed.data;
      const version = randomUUID();
      const next = {
        version,
        encryptedToken: sealValues(tokenLabel(userId, version), { token }),
        encryptedMetadata: sealValues(metadataLabel(userId, version), {
          name: "Agent Tools dual auth",
          scopes: metadata.scopes,
          ...(metadata.expiry !== null && { expiry: metadata.expiry }),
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
