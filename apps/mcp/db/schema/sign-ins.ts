import type { RootBy } from "@agent-tools/internal";
import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { agents } from "./agents";
import { machines } from "./machines";
import { time } from "./time";

/**
 * A sign-in of an agent on a machine. The agent itself is a row in `agents`,
 * like one that signed in at Clerk, so its settings, Approvals and Activity
 * are the same, and so is what ends it: `agents.disconnected_at`. There's no
 * second mark for that here.
 *
 * There are two kinds, and `from_machine_id` tells them apart:
 *
 * - **One that an agent asked for,** with `agent-tools agent add`. Only the
 *   owner's Allow makes it. Until then, one that asks is in `machine_requests`.
 *   There is one agent per name on a machine, with one sign-in: allowing the
 *   same name again makes a new agent with a row of its own, and the old agent
 *   is disconnected in the same step.
 * - **One that was the owner's own,** and that they made "Unnamed": what a call
 *   without a name is on a machine where agents share their user. Its token is
 *   the machine's, and its row in `machines` is revoked in the same step. So a
 *   version from before this sees a machine that's signed out, and never the
 *   owner. Several of these can belong to one Unnamed agent.
 *
 * Disconnecting an agent deletes its rows, so a token never works again, and
 * no row is ever given another token or another agent. A sign-in only ever
 * loses rights: nothing turns one of the second kind back into the owner's.
 */
export const agentSignIns = pgTable(
  "agent_sign_ins",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Goes with its agent, when that row is deleted. */
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    /** Of the token that the CLI made. One that an agent asked for never begins like a machine's: see `sign-ins/token.ts`. One that was the owner's always does. */
    tokenHash: text("token_hash").notNull().unique(),
    /** What it calls itself. Anyone can choose any name. "Unnamed" for one that was the owner's, which no agent can ask for. */
    name: text("name").notNull(),
    /** The machine that it says it's on. Only for showing sign-ins together: nothing ends or opens because of a name. */
    machineName: text("machine_name").notNull(),
    system: text("system").notNull(),
    /** What its own CLI found when it asked: see `Looked` in `sign-ins/kind.ts`. All of it is a claim. Null for one that was the owner's: nobody looked. */
    runsAs: text("runs_as"),
    inContainer: boolean("in_container"),
    /** Null when it found no way to become root. */
    rootBy: text("root_by").$type<RootBy>(),
    /** The sign-ins of the owner's that it could read there. While one of them works, this agent could be the owner. */
    readMachineIds: uuid("read_machine_ids")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    checkedAt: time("checked_at"),
    /** The owner's own sign-in that this was. Null for one that an agent asked for. */
    fromMachineId: uuid("from_machine_id")
      .unique()
      .references(() => machines.id),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (table) => [
    // One agent per name on a machine, among those that asked.
    uniqueIndex("agent_sign_ins_named")
      .on(table.userId, table.machineName, table.name)
      .where(sql`${table.fromMachineId} is null`),
    index().on(table.agentId),
  ],
);

/**
 * The owner's word that the agents on a machine are kept apart: each has a
 * user or a container of its own. One row for each of their own sign-ins
 * there that they said it about, because a machine is nothing but its
 * sign-ins. It changes no rights. The page shows "Separate" only while nothing
 * that an agent's CLI found speaks against it.
 */
export const saidSeparate = pgTable("said_separate", {
  machineId: uuid("machine_id")
    .primaryKey()
    .references(() => machines.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  saidAt: time("said_at").notNull().defaultNow(),
});
