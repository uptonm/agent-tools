import type { Column, PartId } from "@agent-tools/internal";
import { json, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { agents } from "./agents";
import { time } from "./time";

/** What an agent has to be allowed, to take a task. Each part is a need of its own. */
export interface Needs {
  /** A whole column: "writes in GitHub". */
  readonly columns: readonly {
    readonly part: PartId;
    readonly column: Column;
  }[];
  /** Single tools, by name. */
  readonly tools: readonly string[];
}

/**
 * What Agent Tools knows about a Linear issue, and Linear has no place for. An
 * issue without a row needs nothing and is for anyone. Its words, its state
 * and what it came from are in Linear only.
 */
export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    /** Linear's own ID of the issue, which stays when it moves to another team. */
    issueId: text("issue_id").notNull(),
    needs: json("needs").$type<Needs>().notNull(),
    /**
     * Set when only this agent may take it. An agent's row can't be deleted
     * while a task is for it: without it, the task would be for everyone.
     */
    forAgentId: uuid("for_agent_id").references(() => agents.id),
    /** The agent that added it. Null when it was no agent, so this is never emptied either. */
    addedByAgentId: uuid("added_by_agent_id").references(() => agents.id),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (table) => [uniqueIndex().on(table.userId, table.issueId)],
);
