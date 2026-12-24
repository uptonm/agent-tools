import { index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { agents } from "./agents";
import { time } from "./time";

/**
 * `waiting` until the owner decides. `saving` from their yes until it's in the
 * text, and `saved` from then on. The others never got there: `failed` in spite
 * of a yes, `denied` by the owner, `outdated` because the text has changed,
 * `replaced` by the same agent, and `cancelled` with the agent's access.
 */
export type SuggestionStatus =
  | "waiting"
  | "saving"
  | "saved"
  | "failed"
  | "denied"
  | "outdated"
  | "replaced"
  | "cancelled";

/** Changes to a text that an agent suggested and the owner decides about. */
export const suggestions = pgTable(
  "suggestions",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id").notNull(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    /** Which part of Agent Tools has the text, such as `spec`. */
    kind: text("kind").notNull(),
    /** Which text it is, in the words of that part. */
    place: text("place").notNull(),
    /** The same for all that the owner decides about at once: those for one paragraph. */
    request: uuid("request").notNull(),
    /** Tells the same suggestion from another one, and says nothing about what it was. */
    digest: text("digest").notNull(),
    status: text("status")
      .$type<SuggestionStatus>()
      .notNull()
      .default("waiting"),
    /** What goes, what comes and why. Null once nobody needs it any more. */
    encryptedChange: text("encrypted_change"),
    /** What the text looked like when it was last about to be saved. */
    attempt: text("attempt"),
    /** What the owner wrote with a no. */
    encryptedAnswer: text("encrypted_answer"),
    createdAt: time("created_at").notNull().defaultNow(),
    /** When the status last changed. */
    changedAt: time("changed_at").notNull().defaultNow(),
    /** When the agent first heard what came of it. */
    fetchedAt: time("fetched_at"),
  },
  (table) => [
    index().on(table.userId, table.kind, table.place),
    index().on(table.request),
  ],
);
