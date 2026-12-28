import type { Service } from "@agent-tools/internal";
import { foreignKey, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { time } from "./time";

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

/**
 * What the owner switched on at a service where they pick what the tools get
 * to, such as repos on GitHub. Without a row here, nothing is on. It goes with
 * the connection.
 */
export const connectionPicks = pgTable(
  "connection_picks",
  {
    userId: text("user_id").notNull(),
    service: text("service").$type<Service>().notNull(),
    /** The service's own, which stays the same when it gets another name. */
    itemId: text("item_id").notNull(),
    /** What it was called then. Only for showing one that the service doesn't list any more. */
    name: text("name").notNull(),
    pickedAt: time("picked_at").notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.service, table.itemId] }),
    foreignKey({
      columns: [table.userId, table.service],
      foreignColumns: [connections.userId, connections.service],
    }).onDelete("cascade"),
  ],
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

/** Deliberately outside connector_fields: even a read of every setting must
 * never open the owner's personal credential. Goes away with the App. */
export const githubPersonalTokens = pgTable(
  "github_personal_tokens",
  {
    userId: text("user_id").primaryKey(),
    service: text("service").notNull().default("github"),
    version: text("version").notNull(),
    encryptedToken: text("encrypted_token").notNull(),
    encryptedMetadata: text("encrypted_metadata").notNull(),
  },
  (table) => [
    foreignKey({
      columns: [table.userId, table.service],
      foreignColumns: [connections.userId, connections.service],
    }).onDelete("cascade"),
  ],
);
