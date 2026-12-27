import { index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { suggestions } from "./suggestions";
import { time } from "./time";

/** One immutable GitHub revision for each individual choice, never for its whole decision. */
export const specPulls = pgTable("spec_pulls", {
  suggestionId: uuid("suggestion_id")
    .primaryKey()
    .references(() => suggestions.id, { onDelete: "cascade" }),
  /** Repository, file, pull request, commits and the verified worker, if any. */
  encryptedPull: text("encrypted_pull").notNull(),
});

/** Owner feedback is on GitHub. We retain only the publication receipt for retries. */
export const specReviews = pgTable(
  "spec_reviews",
  {
    batchKey: text("batch_key").primaryKey(),
    suggestionId: uuid("suggestion_id")
      .notNull()
      .references(() => specPulls.suggestionId, { onDelete: "cascade" }),
    /** Bound to the choice, immutable head, reviewed version and comment digest. */
    encryptedReceipt: text("encrypted_receipt").notNull(),
    postedAt: time("posted_at").notNull().defaultNow(),
    notifiedAt: time("notified_at"),
  },
  (table) => [index().on(table.suggestionId)],
);
