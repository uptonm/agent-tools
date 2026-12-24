import type { Setup } from "@agent-tools/cloudflare/home-box";
import type {
  Level,
  PartId,
  Service,
  ToolErrorCode,
} from "@agent-tools/internal";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  json,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { ToolList } from "../tool-list";

const time = (name: string) => timestamp(name, { withTimezone: true });

/** What the user saved for each connector, one row per field. */
export const connectorFields = pgTable(
  "connector_fields",
  {
    userId: text("user_id").notNull(),
    service: text("service").$type<Service>().notNull(),
    field: text("field").notNull(),
    encryptedValue: text("encrypted_value").notNull(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.service, table.field] }),
  ],
);

/** What each user approved on a service's own page. */
export const connections = pgTable(
  "connections",
  {
    userId: text("user_id").notNull(),
    service: text("service").$type<Service>().notNull(),
    encryptedValues: text("encrypted_values").notNull(),
    connectedAt: time("connected_at").notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.service] })],
);

/** Replaced by connector_fields. Unused, and kept only so that a rollback finds its keys. */
export const connectorKeys = pgTable(
  "connector_keys",
  {
    userId: text("user_id").notNull(),
    service: text("service").$type<Service>().notNull(),
    encryptedKey: text("encrypted_key").notNull(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.service] })],
);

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

/** Until the owner answers, once. After ten minutes, nobody can any more. */
export type MachineRequestStatus = "waiting" | "connected" | "denied";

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

/** Cloud agents that the owner approved at Clerk. Each is one of Clerk's OAuth clients. */
export const agents = pgTable(
  "agents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    clientId: text("client_id").notNull(),
    /** What the agent calls itself. Anyone can choose any name. */
    name: text("name").notNull(),
    /** The address that got the approval. Says more than the name about who it is. */
    returnsTo: text("returns_to").notNull(),
    toolList: text("tool_list").$type<ToolList>().notNull().default("auto"),
    approvedAt: time("approved_at").notNull().defaultNow(),
    /** When the owner allowed it on our own page. Null while it waits for that, and then it may do nothing. */
    allowedAt: time("allowed_at"),
    lastSeenAt: time("last_seen_at"),
    disconnectedAt: time("disconnected_at"),
  },
  (table) => [unique().on(table.userId, table.clientId)],
);

/**
 * Agents that the owner approved at Clerk, with a sign-in that isn't for our
 * MCP server. They got nothing. Kept to show the owner what went wrong.
 */
export const refusedAgents = pgTable(
  "refused_agents",
  {
    userId: text("user_id").notNull(),
    clientId: text("client_id").notNull(),
    name: text("name").notNull(),
    returnsTo: text("returns_to").notNull(),
    /** The address that the sign-in names. Null when it names none. */
    issuedFor: text("issued_for"),
    lastTriedAt: time("last_tried_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.clientId] })],
);

/** What an agent may do with each part of a service. Nothing, when there is no row. */
export const agentPartLevels = pgTable(
  "agent_part_levels",
  {
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    part: text("part").$type<PartId>().notNull(),
    level: text("level").$type<Level>().notNull(),
    /** What was saved in agent_levels with it. Another one there now is from the version before parts. */
    serviceLevel: text("service_level").$type<Level>().notNull(),
  },
  (table) => [primaryKey({ columns: [table.agentId, table.part] })],
);

/**
 * Replaced by agent_part_levels. Still written, because a rollback brings back
 * the version that reads it: see `levelWithoutParts`.
 */
export const agentLevels = pgTable(
  "agent_levels",
  {
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    service: text("service").$type<Service>().notNull(),
    level: text("level").$type<Level>().notNull(),
  },
  (table) => [primaryKey({ columns: [table.agentId, table.service] })],
);

/** Levels to start an agent with. They're copied, so a row never says which agents got them. */
export const presets = pgTable(
  "presets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    /** What it's for, in the owner's words. */
    about: text("about").notNull(),
    /** What it has no level for is newer than the preset, and off in it. */
    levels: json("levels").$type<Partial<Record<PartId, Level>>>().notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (table) => [
    // Capital letters alone don't tell two of them apart.
    uniqueIndex("presets_user_id_name_index").on(
      table.userId,
      sql`lower(${table.name})`,
    ),
  ],
);

/** Who got the presets that come with Agent Tools. Without it, they would come back once the owner deletes the last one. */
export const givenPresets = pgTable("given_presets", {
  userId: text("user_id").primaryKey(),
  givenAt: time("given_at").notNull().defaultNow(),
});

/** Who paused all of their agents. The version before this one doesn't know it, so a rollback ends every pause. */
export const pauses = pgTable("pauses", {
  userId: text("user_id").primaryKey(),
  since: time("since").notNull().defaultNow(),
});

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

/** Changes that an agent asked for and the owner decides about. */
export const approvals = pgTable(
  "approvals",
  {
    id: uuid("id").primaryKey(),
    userId: text("user_id").notNull(),
    agentId: uuid("agent_id")
      .notNull()
      .references(() => agents.id),
    service: text("service").$type<Service>().notNull(),
    tool: text("tool").notNull(),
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
    createdAt: time("created_at").notNull().defaultNow(),
    /** When the status last changed. */
    changedAt: time("changed_at").notNull().defaultNow(),
    /** When the agent first got its final answer. */
    fetchedAt: time("fetched_at"),
  },
  (table) => [index().on(table.userId, table.createdAt)],
);

/** Codes that download the CLI once, for a new machine. A used one is deleted. */
export const installCodes = pgTable("install_codes", {
  codeHash: text("code_hash").primaryKey(),
  expiresAt: time("expires_at").notNull(),
});

/** The one machine that home lab calls go through, and how to reach it. */
export const homeBoxes = pgTable("home_boxes", {
  userId: text("user_id").primaryKey(),
  machineId: uuid("machine_id")
    .notNull()
    .references(() => machines.id),
  address: text("address").notNull(),
  accessId: text("access_id").notNull(),
  encryptedAccessSecret: text("encrypted_access_secret").notNull(),
  accessExpiresOn: date("access_expires_on"),
  encryptedToken: text("encrypted_token").notNull(),
  /** Opens the Cloudflare Tunnel. Null when the owner made the tunnel by hand. */
  encryptedTunnelToken: text("encrypted_tunnel_token"),
  lastSeenAt: time("last_seen_at"),
});

/** Both as ISO times. Cloudflare says when it ends together with the token. */
export interface SetupSignIn {
  readonly startedAt: string;
  readonly endsAt: string | null;
}

/**
 * The last run of the home box's setup with Cloudflare, one row per user.
 * Written before the first thing is made and after each one, so a run that
 * stops halfway leaves nothing unknown.
 */
export const homeBoxSetups = pgTable("home_box_setups", {
  userId: text("user_id").primaryKey(),
  machineId: uuid("machine_id").references(() => machines.id),
  /** What it made, or null when nothing of it is left. */
  made: json("made").$type<Setup>(),
  /** Until the home box is saved with them. */
  encryptedKeys: text("encrypted_keys"),
  /** Set while one is running, so there's never a second one next to it. */
  busyUntil: time("busy_until"),
  /** Its sign-in at Cloudflare, from right before there is one until it was ended. */
  signIn: json("sign_in").$type<SetupSignIn>(),
});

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
