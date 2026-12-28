import { and, eq } from "drizzle-orm";
import { db } from "./client";
import {
  personalMetadata,
  personalTokenExpired,
  tokenLabel,
} from "./github-personal";
import { githubPersonalTokens as tokens } from "./schema/connections";
import { openValues } from "./sealed-values";

/** Only for the hosted GitHub personal-token sender, after authorization.
 * Never substitute a newer credential for the one authorized. */
export async function readNotificationsToken(userId: string, version: string) {
  const metadata = await personalMetadata(userId);
  if (
    !metadata?.scopes ||
    metadata.version !== version ||
    personalTokenExpired(metadata.expiry)
  )
    return;
  const [row] = await db()
    .select({ sealed: tokens.encryptedToken })
    .from(tokens)
    .where(and(eq(tokens.userId, userId), eq(tokens.version, version)));
  return row && openValues(tokenLabel(userId, version), row.sealed).token;
}
