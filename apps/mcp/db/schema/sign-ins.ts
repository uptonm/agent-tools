import {
  boolean,
  index,
  pgTable,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { RootBy } from "../../sign-ins/kind";
import { agents } from "./agents";
import { machines } from "./machines";
import { time } from "./time";

/**
 * The sign-in of an agent on a machine, made with `agent-tools agent add`. The
 * agent itself is a row in `agents`, like one that signed in at Clerk, so its
 * settings, Approvals and Activity are the same. There is one row per agent,
 * and one agent per name on a machine: asking again never adds a second one.
 */
export const agentSignIns = pgTable(
  "agent_sign_ins",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    /** Goes with its agent, when one that still waits is dropped. */
    agentId: uuid("agent_id")
      .notNull()
      .unique()
      .references(() => agents.id, { onDelete: "cascade" }),
    /** Of the token that the CLI made. It never begins like a machine's: see `sign-ins/token.ts`. */
    tokenHash: text("token_hash").notNull().unique(),
    /** What it calls itself. Anyone can choose any name. */
    name: text("name").notNull(),
    /** The machine that it says it's on. That's how the site puts sign-ins on one machine together. */
    machineName: text("machine_name").notNull(),
    system: text("system").notNull(),
    /** What its own CLI found when it asked: see `Looked` in `sign-ins/kind.ts`. All of it is a claim. */
    runsAs: text("runs_as").notNull(),
    inContainer: boolean("in_container").notNull(),
    /** Null when it found no way to become root. */
    rootBy: text("root_by").$type<RootBy>(),
    /** A sign-in of the owner's that it could read there. While that one works, this agent could be the owner. */
    readMachineId: uuid("read_machine_id").references(() => machines.id),
    checkedAt: time("checked_at").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
    lastSeenAt: time("last_seen_at"),
    /** When the owner removed the agent, or signed its machine out. Its token never works again. */
    removedAt: time("removed_at"),
  },
  (table) => [
    unique().on(table.userId, table.machineName, table.name),
    index().on(table.userId, table.machineName),
  ],
);
