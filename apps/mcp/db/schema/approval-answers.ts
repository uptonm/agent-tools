import { index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { time } from "./time";

/** The exact answer and what it was for, even after the request's inputs are gone. */
export const approvalAnswers = pgTable(
  "approval_answers",
  {
    activityId: uuid("activity_id").primaryKey(),
    userId: text("user_id").notNull(),
    agentId: uuid("agent_id").notNull(),
    itemId: text("item_id").notNull(),
    encryptedAnswer: text("encrypted_answer").notNull(),
    answeredAt: time("answered_at").notNull().defaultNow(),
  },
  (table) => [index().on(table.userId, table.itemId, table.answeredAt)],
);
