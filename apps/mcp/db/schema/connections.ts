import type { Service } from "@agent-tools/internal";
import { pgTable, primaryKey, text } from "drizzle-orm/pg-core";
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
