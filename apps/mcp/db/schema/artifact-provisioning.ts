import { boolean, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { time } from "./time";

/** An unfinished cross-service write, with the token ID once Cloudflare returns it. */
export const artifactProvisioning = pgTable("artifact_provisioning", {
  projectId: text("project_id").primaryKey(),
  userId: text("user_id").notNull(),
  accountId: text("account_id").notNull(),
  attemptId: uuid("attempt_id").notNull(),
  cloudflareAuthorizationId: uuid("cloudflare_authorization_id").notNull(),
  encryptedTokenId: text("encrypted_token_id"),
  verified: boolean("verified").notNull().default(false),
  checkAfter: time("check_after").notNull(),
});
