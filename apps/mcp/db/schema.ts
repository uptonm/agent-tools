import type { Service, ToolErrorCode } from "@agent-tools/internal";
import {
  date,
  index,
  integer,
  json,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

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

/** What identifies this server to each service. One for all users. */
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
  lastSeenAt: time("last_seen_at"),
});

/** One row per tool call: what was sent, never what came back. */
export const activity = pgTable(
  "activity",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    machineId: uuid("machine_id")
      .notNull()
      .references(() => machines.id),
    tool: text("tool").notNull(),
    /** Null when the request body was not JSON. */
    input: json("input"),
    errorCode: text("error_code").$type<ToolErrorCode>(),
    errorMessage: text("error_message"),
    durationMs: integer("duration_ms").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (table) => [index().on(table.userId, table.createdAt)],
);
