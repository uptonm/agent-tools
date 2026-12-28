import type { Capability, Heartbeat } from "@agent-tools/internal";
import { boolean, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { machines } from "./machines";
import { time } from "./time";

/** An existing scoped sign-in is the identity. Keep the binding on revocation
 * so a missing heartbeat can never select the legacy path. */
export const daemons = pgTable("daemons", {
  id: uuid("id")
    .primaryKey()
    .references(() => machines.id),
  userId: text("user_id").notNull(),
  allowed: jsonb("allowed").$type<Capability[]>().notNull(),
  report: jsonb("report").$type<Heartbeat>(),
  legacy: boolean("legacy").notNull().default(false),
  seen: time("seen"),
  revoked: time("revoked"),
});
