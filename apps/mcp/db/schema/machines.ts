import { boolean, index, pgTable, text, uuid } from "drizzle-orm/pg-core";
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

/** Codes that download the CLI once, for a new machine. A used one is deleted. */
export const installCodes = pgTable("install_codes", {
  codeHash: text("code_hash").primaryKey(),
  expiresAt: time("expires_at").notNull(),
});
