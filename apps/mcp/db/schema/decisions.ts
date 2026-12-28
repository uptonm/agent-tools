import { sql } from "drizzle-orm";
import {
  index,
  integer,
  json,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { time } from "./time";

/**
 * `waiting` until the owner answers, then `answered` until that is carried out,
 * or `stuck` when it can't be. The others are over: `done`, `dropped` by the
 * owner after it got stuck, `late` when nobody answered in time, and `gone`
 * when there was nothing left to decide, and `recorded` for an update that
 * needs no answer.
 */
export type DecisionStatus =
  | "waiting"
  | "answered"
  | "stuck"
  | "done"
  | "dropped"
  | "late"
  | "withdrawn"
  | "gone"
  | "recorded";

/** What's carried out: what the owner said. `drop` instead, when that got stuck and they gave it up. `late` when they said nothing, and its time was over. */
export type AnswerKind = "yes" | "no" | "choice" | "drop" | "late";

/** Who asked for a decision. An agent or a machine only by its ID, because its name can change. */
export type AskedBy =
  | { readonly agentId: string }
  | { readonly machineId: string }
  | { readonly isOwner: true };

/** What waits for the owner and isn't a tool call. */
export const decisions = pgTable(
  "decisions",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id").notNull(),
    /** Its entry in `decision-kinds.ts`. */
    kind: text("kind").notNull(),
    /** The ID that its module gave it. */
    about: text("about").notNull(),
    /** What the notification called it. */
    encryptedTitle: text("encrypted_title").notNull(),
    status: text("status").$type<DecisionStatus>().notNull().default("waiting"),
    /** Null until there is one. */
    answer: text("answer").$type<AnswerKind>(),
    /** The owner's sentence, or what they chose. Null without one, and once it's over. */
    encryptedWords: text("encrypted_words"),
    /** `Shown.version` of what they answered. Null until then, when nobody did, and once it's over. */
    encryptedVersion: text("encrypted_version"),
    /** How often it was tried to carry the answer out. */
    tries: integer("tries").notNull().default(0),
    /** When it's tried next. Moved on before each try, so one that breaks off is tried again. */
    nextTryAt: time("next_try_at"),
    /** Why the last try didn't work, as JSON. Null once it's over. */
    encryptedProblem: text("encrypted_problem"),
    /** How the answer ended, as JSON. Null until it's done, and when its kind had nothing to say about that. */
    encryptedEnding: text("encrypted_ending"),
    /** What the owner saw, or the words of an update that needs no answer. */
    encryptedContext: text("encrypted_context"),
    /** The neighboring plan presses. Links survive an answer and routine history cleanup. */
    supersedes: uuid("supersedes"),
    supersededBy: uuid("superseded_by"),
    /** Null when its kind doesn't say who, and for those from before this was kept. */
    askedBy: json("asked_by").$type<AskedBy>(),
    /** Until when the owner can answer. Null for as long as it takes. */
    endsAt: time("ends_at"),
    createdAt: time("created_at").notNull().defaultNow(),
    /** When the status last changed. */
    changedAt: time("changed_at").notNull().defaultNow(),
  },
  (table) => [
    index().on(table.userId, table.createdAt),
    // One question about each thing at most. While an answer is carried out,
    // there can be a new one.
    uniqueIndex("decisions_waiting")
      .on(table.userId, table.kind, table.about)
      .where(sql`${table.status} = 'waiting'`),
  ],
);
