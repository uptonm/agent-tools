import { index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { agents } from "./agents";
import { time } from "./time";

/**
 * `waiting` until the owner has seen to it. Then `done` for a task, or
 * `declined` when they won't do it, and `answered` for a question. `ended` when
 * none of these will come: the owner disconnected the agent, or dropped an
 * answer that couldn't be saved. Senders can withdraw or supersede a waiting
 * message. Acknowledgments are `recorded` without waiting.
 */
export type MessageStatus =
  | "waiting"
  | "done"
  | "declined"
  | "answered"
  | "ended"
  | "recorded"
  | "withdrawn"
  | "superseded";

/** What agents ask the owner to do or to answer. Each has a decision with the same ID. */
export const messagesToOwner = pgTable(
  "messages_to_owner",
  {
    /** Its decision's. */
    id: uuid("id").primaryKey(),
    userId: text("user_id").notNull(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    /** Its decision's, in `decision-kinds.ts`. */
    kind: text("kind").notNull(),
    /** What its decision is about: tells the same message from another one, and says nothing about what it was. */
    digest: text("digest").notNull(),
    status: text("status").$type<MessageStatus>().notNull().default("waiting"),
    /** The text, the steps and the answers to pick from. */
    encryptedWords: text("encrypted_words").notNull(),
    /** What the owner picked or wrote. Null for a task that's done, and until then. */
    encryptedAnswer: text("encrypted_answer"),
    createdAt: time("created_at").notNull().defaultNow(),
    /** When the status last changed. */
    changedAt: time("changed_at").notNull().defaultNow(),
  },
  (table) => [index().on(table.agentId, table.createdAt)],
);
