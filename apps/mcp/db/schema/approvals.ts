import type { OwnPart, Service } from "@agent-tools/internal";
import { index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { agents } from "./agents";
import { time } from "./time";

/**
 * `waiting` until the owner decides. `denied`, `expired` and `cancelled` never
 * ran. `running` becomes `done`, or `unknown` when the server stopped halfway.
 */
export type ApprovalStatus =
  | "waiting"
  | "denied"
  | "expired"
  | "cancelled"
  | "running"
  | "done"
  | "unknown";

/** Calls that an agent asked for and the owner decides about. */
export const approvals = pgTable(
  "approvals",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id").notNull(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    service: text("service").$type<Service | OwnPart>().notNull(),
    tool: text("tool").notNull(),
    /** The open queue run that authorized this CLI worker call. */
    workerRunId: uuid("worker_run_id"),
    /** Tells the same call from another one, and says nothing about what it was. */
    digest: text("digest").notNull(),
    /** Which connection it was asked for: see `connectionVersion`. */
    connection: text("connection").notNull(),
    status: text("status").$type<ApprovalStatus>().notNull().default("waiting"),
    /** Null once it can't run any more. */
    encryptedInput: text("encrypted_input"),
    /** What the service itself asks the owner before it does this. Null while nothing is open. */
    encryptedQuestion: text("encrypted_question"),
    /** Null until it ran, and again soon after the agent got it. */
    encryptedResult: text("encrypted_result"),
    /** The logged delegated answer that started or denied this revision. */
    delegatedActivityId: uuid("delegated_activity_id"),
    createdAt: time("created_at").notNull().defaultNow(),
    /** When the status last changed. */
    changedAt: time("changed_at").notNull().defaultNow(),
    /** When the agent first got its final answer. */
    fetchedAt: time("fetched_at"),
    /** A worker that just heard the outcome has this long to fetch the receipt. */
    workerFetchUntil: time("worker_fetch_until"),
  },
  (table) => [index().on(table.userId, table.createdAt)],
);
