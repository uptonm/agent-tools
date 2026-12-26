import { pgTable, text, uuid } from "drizzle-orm/pg-core";
import { time } from "./time";

/** An unfinished cross-service write. The attempt ID names the resources to clean up. */
export const artifactProvisioning = pgTable("artifact_provisioning", {
  projectId: text("project_id").primaryKey(),
  userId: text("user_id").notNull(),
  accountId: text("account_id").notNull(),
  attemptId: uuid("attempt_id").notNull(),
  checkAfter: time("check_after").notNull(),
});
