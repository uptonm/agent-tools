import { index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { time } from "./time";

export type NotificationReason = "question" | "approval" | "test" | "access";

/** The owner’s delivery history. It contains no push addresses or keys. */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id").notNull(),
    reason: text("reason").$type<NotificationReason>().notNull(),
    requestId: uuid("request_id"),
    content: text("content").notNull(),
    /** Null while the sends are in flight. */
    deliveries: text("deliveries"),
    createdAt: time("created_at").notNull().defaultNow(),
    openedAt: time("opened_at"),
  },
  (table) => [index().on(table.userId, table.createdAt)],
);
