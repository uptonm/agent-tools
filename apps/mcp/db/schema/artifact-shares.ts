import { pgTable, text, uuid } from "drizzle-orm/pg-core";
import { time } from "./time";

export const artifactShares = pgTable("artifact_shares", {
  /** Uses the approval ID, which the sender has before the link is created. */
  id: uuid("id").primaryKey(),
  userId: text("user_id").notNull(),
  agentId: uuid("agent_id").notNull(),
  name: text("name").notNull(),
  version: text("version").notNull(),
  tokenHash: text("token_hash").notNull(),
  expiresAt: time("expires_at").notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
  revokedAt: time("revoked_at"),
});
