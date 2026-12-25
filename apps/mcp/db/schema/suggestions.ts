import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { agents } from "./agents";
import { machines } from "./machines";
import { time } from "./time";

/**
 * `waiting` until the owner decides. `saving` from their yes until it's in the
 * text, and `saved` from then on. `failed` when that didn't work, and they can
 * still try again. `proposed` when somebody has to take it over where the text
 * is, such as in a pull request. The others are over: `reworded` when it was
 * taken over there without what the owner had approved, `closed` when it was
 * turned down there, `dropped` by the owner after a yes that didn't work,
 * `denied` by them, `outdated` because the text has changed, `replaced` by the
 * same agent, `cancelled` with the agent's access, `gone` when the site can't
 * get to the text any more, and `undone` when it was in the text and the owner
 * put back what was there before.
 *
 * One on Allow is `saving` from the start, while it waits in line for its turn.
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
  | "gone"
  | "undone";

/** Changes to a text that an agent or a machine suggested. The owner decides about them, or has decided before by setting the agent to Allow. */
export const suggestions = pgTable(
  "suggestions",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id").notNull(),
    agentId: uuid("agent_id").references(() => agents.id),
    /** The machine whose CLI suggested it, instead of an agent. */
    machineId: uuid("machine_id").references(() => machines.id),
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
    /** Whether it's saved without a press, because its agent was on Allow. False again once it has to wait for the owner after all. */
    isAllowed: boolean("is_allowed").notNull().default(false),
    /** Which text it is, what goes, what comes and why. Null once nobody needs it any more. One on Allow keeps it after it's saved, for the page and to put it back. */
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
    /** How often one on Allow has had its turn, when it last did, and when it may have the next one. */
    tries: integer("tries").notNull().default(0),
    triedAt: time("tried_at"),
    nextTryAt: time("next_try_at"),
  },
  (table) => [
    index().on(table.textDigest),
    index().on(table.request),
    index().on(table.agentId, table.createdAt),
    check(
      "suggestions_one_suggester",
      sql`(${table.agentId} is null) <> (${table.machineId} is null)`,
    ),
  ],
);
