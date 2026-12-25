import type { Column, PartId } from "@agent-tools/internal";
import { isNull, sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  json,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { agents } from "./agents";
import { machines } from "./machines";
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
    /**
     * The agent that last wrote its title, its text or its state, by adding it
     * or with Linear's own tools, and whose words the owner hasn't said yes to.
     * Linear shows those changes as the owner's, so only this tells them
     * apart. While it's set, nobody is offered the task. Their yes empties it.
     */
    changedByAgentId: uuid("changed_by_agent_id").references(() => agents.id),
    /** When that was. A yes only counts from a page that was loaded after it. */
    changedAt: time("changed_at"),
    /** When the owner last said yes to what an agent wrote. Null when they never had to, or never did. */
    allowedAt: time("allowed_at"),
    /** Tries that ended before this don't count toward its two: the owner said to try again. */
    triesFrom: time("tries_from"),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex().on(table.userId, table.issueId),
    check(
      "tasks_changed_whole",
      sql`(${table.changedByAgentId} is null) = (${table.changedAt} is null)`,
    ),
  ],
);

/**
 * How a try ended. `stopped` when it wasn't the taker's doing: the owner
 * changed the task in Linear, disconnected the agent, or no longer allows what
 * the task needs.
 */
export type Ending =
  "done" | "failed" | "given back" | "gone quiet" | "stopped";

/**
 * One claim of a task, by an agent or a machine. The open one is who holds the
 * task: there's no second place that says so. Postgres itself makes sure that a
 * task has one open try, and an agent too.
 */
export const tries = pgTable(
  "tries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id),
    userId: text("user_id").notNull(),
    agentId: uuid("agent_id").references(() => agents.id),
    machineId: uuid("machine_id").references(() => machines.id),
    startedAt: time("started_at").notNull(),
    /** When the taker last said how it goes. Its 30 minutes of silence count from here. */
    heardAt: time("heard_at").notNull(),
    /** Null while it holds the task. */
    endedAt: time("ended_at"),
    ending: text("ending").$type<Ending>(),
    /**
     * When Linear was brought in line with how it ended: done there, or ready
     * again. Null until then, and while it's open. Until it's set, the issue is
     * still started in Linear, so nobody is offered the task.
     */
    settledAt: time("settled_at"),
    /** The taker's last line about where it is. */
    encryptedWhere: text("encrypted_where"),
    /**
     * What it said at the end, for the owner. Whoever tries next only reads it
     * if it wrote it itself, or if a machine did: until messages between
     * agents have their protection, one agent's words don't reach another.
     */
    encryptedReport: text("encrypted_report"),
    /** What it said that it lacked. The task needs that from then on, and this says who added it. */
    missing: json("missing").$type<Needs>(),
  },
  (table) => [
    check(
      "tries_one_taker",
      sql`(${table.agentId} is null) <> (${table.machineId} is null)`,
    ),
    check(
      "tries_ended_whole",
      sql`(${table.endedAt} is null) = (${table.ending} is null)`,
    ),
    // One claim wins.
    uniqueIndex("tries_open_task")
      .on(table.taskId)
      .where(isNull(table.endedAt)),
    // An agent holds one task at a time. A machine can hold several: more than one person or program can sit behind it.
    uniqueIndex("tries_open_agent")
      .on(table.agentId)
      .where(isNull(table.endedAt)),
    index().on(table.userId, table.endedAt),
  ],
);

/** What a made thing is. A `link` is anything else with an address, such as a file. */
export type MadeKind = "pull request" | "link" | "part" | "task";

/**
 * That a try made something, and nothing about it: its link and its title are
 * in Linear, on the issue. What the owner removes there is gone here too.
 */
export const made = pgTable(
  "made",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id),
    tryId: uuid("try_id")
      .notNull()
      .references(() => tries.id),
    userId: text("user_id").notNull(),
    kind: text("kind").$type<MadeKind>().notNull(),
    /** Of the link, or of Linear's ID for a part or a task. It only says whether this is new. */
    digest: text("digest").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  // The same thing twice is one thing.
  (table) => [uniqueIndex().on(table.taskId, table.digest)],
);

/**
 * How many of an owner's tasks can't move on their own, as whoever last looked
 * at all of them found it. It's for the number in the navigation, which is on
 * every page and can't ask Linear each time. There's no row before the first
 * look, and none while there's nothing to count from.
 */
export const taskCounts = pgTable("task_counts", {
  userId: text("user_id").primaryKey(),
  cantMove: integer("cant_move").notNull(),
});
