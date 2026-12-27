import type { RootBy } from "@agent-tools/internal";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { time } from "./time";

export const machines = pgTable("machines", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id").notNull(),
  name: text("name").notNull(),
  system: text("system").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  createdAt: time("created_at").notNull().defaultNow(),
  lastSeenAt: time("last_seen_at"),
  revokedAt: time("revoked_at"),
  /**
   * Set once `serve` ran with this sign-in, and never taken back. It isn't the
   * owner's CLI then, but a service that's always on, so it can't use any tool.
   */
  isHomeConnection: boolean("is_home_connection").notNull().default(false),
});

/** Dispatch checks the same stable environment ID that the owner selected. */
export const machineCordons = pgTable(
  "machine_cordons",
  {
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    environment: text("environment").notNull(),
    drainAt: time("drain_at"),
  },
  (table) => [primaryKey({ columns: [table.userId, table.environment] })],
);

/** Queue destinations are identified by T3's stable environment ID. */
export const queueMachines = pgTable(
  "queue_machines",
  {
    userId: text("user_id").notNull(),
    environment: text("environment").notNull(),
    name: text("name").notNull(),
    primary: boolean("is_primary").notNull(),
    capacity: integer("capacity").notNull(),
    powerRequired: boolean("power_required").notNull().default(false),
    powerTokenHash: text("power_token_hash").unique(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.environment] })],
);

/** Current signal only. The migration makes this table unlogged. */
export const queuePowerSignals = pgTable("queue_power_signals", {
  tokenHash: text("token_hash").primaryKey(),
  /** Null means the helper explicitly asked this machine to drain. */
  availableUntil: time("available_until"),
});

/**
 * Until the owner answers, once. After ten minutes, nobody can any more.
 *
 * An agent's request has words of its own, on purpose. A version from before
 * there were any reads this table too, and would connect a row that waits as a
 * machine, which is its owner. It only ever answers "waiting", and shows
 * anything but that and "connected" as "Nothing was connected".
 */
export type MachineRequestStatus =
  | "waiting"
  | "connected"
  | "denied"
  | "agent_waiting"
  | "agent_allowed"
  | "agent_denied";

/**
 * Machines that ask to be connected. Anyone can ask, so a row opens nothing by
 * itself, and it's deleted after minutes.
 */
export const machineRequests = pgTable(
  "machine_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** What the owner compares. It gives nothing to anyone else, so it isn't hashed. */
    code: text("code").notNull().unique(),
    /** Of the token that the machine made for itself. */
    tokenHash: text("token_hash").notNull().unique(),
    /** What it calls itself. Anyone can choose any name. */
    name: text("name").notNull(),
    system: text("system").notNull(),
    status: text("status")
      .$type<MachineRequestStatus>()
      .notNull()
      .default("waiting"),
    /** Tells one network from another, and doesn't say which it is. */
    network: text("network").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
    /**
     * Only for an agent that asks, with `agent-tools agent add`: what it calls
     * itself, and what its own CLI found where it runs. `name` is then the
     * machine that it says it's on. All of it is a claim.
     */
    agentName: text("agent_name"),
    runsAs: text("runs_as"),
    inContainer: boolean("in_container"),
    rootBy: text("root_by").$type<RootBy>(),
    /** Of the sign-ins that it could read there. Which of them are the owner's and work is looked up, never taken from here. */
    readsTokenHashes: text("reads_token_hashes").array(),
  },
  (table) => [
    index().on(table.network, table.createdAt),
    index().on(table.createdAt),
  ],
);

/** When the owner typed a code that no machine has. Kept for minutes, to stop somebody from trying many. */
export const wrongMachineCodes = pgTable(
  "wrong_machine_codes",
  {
    userId: text("user_id").notNull(),
    triedAt: time("tried_at").notNull().defaultNow(),
  },
  (table) => [index().on(table.userId, table.triedAt)],
);

/** Codes that download the CLI once, for a new machine. A used one is deleted. */
export const installCodes = pgTable("install_codes", {
  codeHash: text("code_hash").primaryKey(),
  expiresAt: time("expires_at").notNull(),
});

export interface DrainThread {
  id: string;
  name: string;
  state: "running" | "waiting" | "checkpoint" | "unresolved";
  reason: string;
  turn?: string | undefined;
  branch?: string | undefined;
  commit?: string | undefined;
}

export interface DrainReport {
  threads: DrainThread[];
  monitors: string[];
  unavailable: boolean;
  observedAt?: string;
}

/** Activity for an owner or proxy drain survives uncordoning the destination. */
export const machineDrains = pgTable(
  "machine_drains",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    environment: text("environment").notNull(),
    name: text("name").notNull(),
    startedAt: time("started_at").notNull(),
    releasedAt: time("released_at"),
    revision: integer("revision").notNull().default(0),
    report: jsonb("report").$type<DrainReport>(),
  },
  (table) => [index().on(table.userId, table.startedAt)],
);
