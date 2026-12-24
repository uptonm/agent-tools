import type { ToolErrorCode } from "@agent-tools/internal";
import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  json,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { agents } from "./agents";
import { approvals } from "./approvals";
import { machines } from "./machines";
import { time } from "./time";

/** Which way a call came in. The route that took it decides, never what the caller sends. */
export type Via = "cli" | "mcp";

/** One row per tool call, of a machine or an agent: what was sent, never what came back. */
export const activity = pgTable(
  "activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    machineId: uuid("machine_id").references(() => machines.id),
    agentId: uuid("agent_id").references(() => agents.id),
    /** Null for a machine's calls from before this was saved. */
    via: text("via").$type<Via>(),
    tool: text("tool").notNull(),
    /** Null when the request body was not JSON. */
    input: json("input"),
    /** Null when it worked. `unfinished` is there from the start of a change until its end is known. */
    errorCode: text("error_code").$type<ToolErrorCode | "unfinished">(),
    errorMessage: text("error_message"),
    durationMs: integer("duration_ms").notNull(),
    /** The request that this call made, or that the owner approved. */
    approvalId: uuid("approval_id").references(() => approvals.id, {
      onDelete: "set null",
    }),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (table) => [
    index().on(table.userId, table.createdAt),
    check(
      "activity_one_caller",
      sql`num_nonnulls(${table.machineId}, ${table.agentId}) = 1`,
    ),
  ],
);
