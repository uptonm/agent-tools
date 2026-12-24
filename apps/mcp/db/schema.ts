import type { Setup } from "@agent-tools/cloudflare/home-box";
import type { Service, ToolErrorCode } from "@agent-tools/internal";
import { sql } from "drizzle-orm";
import {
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
  uuid,
} from "drizzle-orm/pg-core";
import type { Level } from "../may-call";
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

/** Unused: services' apps are settings now. Kept until GitHub's is proven there. */
export const serverApps = pgTable("server_apps", {
  service: text("service").$type<Service>().primaryKey(),
  encryptedValues: text("encrypted_values").notNull(),
  updatedAt: time("updated_at").notNull().defaultNow(),
});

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
});

/** Cloud agents that the owner approved. Each is one of Clerk's OAuth clients. */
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

/** What an agent may do with each service. Nothing, when there is no row. */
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

/** One row per tool call, of a machine or an agent: what was sent, never what came back. */
export const activity = pgTable(
  "activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    machineId: uuid("machine_id").references(() => machines.id),
    agentId: uuid("agent_id").references(() => agents.id),
    tool: text("tool").notNull(),
    /** Null when the request body was not JSON. */
    input: json("input"),
    errorCode: text("error_code").$type<ToolErrorCode>(),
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
