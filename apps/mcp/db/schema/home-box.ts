import type { Setup } from "@agent-tools/cloudflare/home-box";
import { date, json, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { machines } from "./machines";
import { time } from "./time";

export interface HomeBoxObservation {
  readonly at: number;
  readonly online: boolean;
  readonly since: number;
}

export interface HomeBoxHealth {
  readonly observations: readonly HomeBoxObservation[];
  readonly lastHandshakeAt: number | null;
}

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
  health: json("health").$type<HomeBoxHealth>(),
  healthCheckedAt: time("health_checked_at"),
  accessSavedAt: time("access_saved_at"),
  tokenSavedAt: time("token_saved_at"),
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
