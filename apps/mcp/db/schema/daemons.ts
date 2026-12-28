import type { Capability, Heartbeat } from "@agent-tools/internal";
import { sql } from "drizzle-orm";
import {
  boolean,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { machines } from "./machines";
import { time } from "./time";

/** An existing scoped sign-in is the identity. Keep the binding on revocation
 * so a missing heartbeat can never select the legacy path. */
export const daemons = pgTable(
  "daemons",
  {
    id: uuid("id")
      .primaryKey()
      .references(() => machines.id),
    userId: text("user_id").notNull(),
    allowed: jsonb("allowed").$type<Capability[]>().notNull(),
    report: jsonb("report").$type<Heartbeat>(),
    environment: text("environment"),
    encryptedTunnel: text("encrypted_tunnel"),
    legacy: boolean("legacy").notNull().default(false),
    seen: time("seen"),
    revoked: time("revoked"),
  },
  (table) => [
    uniqueIndex("daemon_environment")
      .on(table.userId, table.environment)
      .where(sql`${table.legacy}=false and ${table.revoked} is null`),
  ],
);
