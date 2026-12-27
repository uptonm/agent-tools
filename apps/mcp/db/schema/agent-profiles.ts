import { pgTable, text, uuid } from "drizzle-orm/pg-core";
import { agents } from "./agents";

/** Presentation only. No sign-in, permission or audit lookup reads this table. */
export const agentProfiles = pgTable("agent_profiles", {
  agentId: uuid("agent_id")
    .primaryKey()
    .references(() => agents.id, { onDelete: "cascade" }),
  displayName: text("display_name"),
  /** A small WebP data URL made here. The remote address is never kept. */
  picture: text("picture"),
});
