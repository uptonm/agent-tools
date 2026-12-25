import { index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { agents } from "./agents";
import { time } from "./time";

/**
 * `waiting` until the owner decides. `saving` from their yes until it's in the
 * text, and `saved` from then on. `failed` when that didn't work, and they can
 * still try again. `proposed` when somebody has to take it over where the text
 * is, such as in a pull request. The others are over: `reworded` when it was
 * taken over there without what the owner had approved, `closed` when it was
 * turned down there, `dropped` by the owner after a yes that didn't work,
 * `denied` by them, `outdated` because the text has changed, `replaced` by the
 * same agent, `cancelled` with the agent's access, and `gone` when the site
 * can't get to the text any more.
 */
export type SuggestionStatus =
  | "waiting"
  | "saving"
  | "saved"
  | "proposed"
  | "reworded"
  | "closed"
  | "failed"
  | "dropped"
  | "denied"
  | "outdated"
  | "replaced"
  | "cancelled"
  | "gone";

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
    /** Stands for the text, to find all that's about it. Says nothing about which one it is. */
    textDigest: text("text_digest").notNull(),
    /** The same for all that the owner decides about at once: those for one paragraph. */
    request: uuid("request").notNull(),
    /** Tells the same suggestion from another one, and says nothing about what it was. */
    digest: text("digest").notNull(),
    status: text("status")
      .$type<SuggestionStatus>()
      .notNull()
      .default("waiting"),
    /** Which text it is, what goes, what comes and why. Null once nobody needs it any more. */
    encryptedChange: text("encrypted_change"),
    /** What the owner wrote with a no. Or where a proposed one is, or was. */
    encryptedAnswer: text("encrypted_answer"),
    createdAt: time("created_at").notNull().defaultNow(),
    /** When the owner said yes. */
    approvedAt: time("approved_at"),
    /** When the status last changed. */
    changedAt: time("changed_at").notNull().defaultNow(),
    /** When the agent first heard what came of it. */
    fetchedAt: time("fetched_at"),
    /** When the home was last asked whether it's saved after all, because its agent asked. */
    lookedAt: time("looked_at"),
  },
  (table) => [
    index().on(table.textDigest),
    index().on(table.request),
    index().on(table.agentId, table.createdAt),
  ],
);
