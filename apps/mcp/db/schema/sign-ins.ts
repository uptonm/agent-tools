import { boolean, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { agents } from "./agents";
import { machines } from "./machines";
import { time } from "./time";

/** A way to become root that the CLI found. Root reads every sign-in on its machine. */
export type RootBy =
  /** It runs as root, and not in a container. */
  | "root"
  /** `sudo` asked it for no password. */
  | "sudo"
  /** It may use Docker, which can start a container as root over the whole machine. */
  | "docker";

/**
 * The sign-in of an agent on a machine, made with `agent-tools agent add`. The
 * agent itself is a row in `agents`, like one that signed in at Clerk, so its
 * settings, Approvals and Activity are the same, and so is what ends it:
 * `agents.disconnected_at`. There's no second mark for that here.
 *
 * A row is only ever made by the owner's Allow. Until then, one that asks is
 * in `machine_requests`. There is one row per agent, and one agent per name on
 * a machine: allowing the same name again gives this row a new token.
 */
export const agentSignIns = pgTable(
  "agent_sign_ins",
  {
    /** Goes with its agent, when that row is deleted. */
    agentId: uuid("agent_id")
      .primaryKey()
      .references(() => agents.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    /** Of the token that the CLI made. It never begins like a machine's: see `sign-ins/token.ts`. */
    tokenHash: text("token_hash").notNull().unique(),
    /** What it calls itself. Anyone can choose any name. */
    name: text("name").notNull(),
    /** The machine that it says it's on. Only for showing sign-ins together: nothing ends or opens because of a name. */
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
  },
  (table) => [unique().on(table.userId, table.machineName, table.name)],
);
