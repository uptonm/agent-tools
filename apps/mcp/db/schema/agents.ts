import type { Level, PartId, Service } from "@agent-tools/internal";
import { pgTable, primaryKey, text, unique, uuid } from "drizzle-orm/pg-core";
import type { ToolList } from "../../access/tool-list";
import { time } from "./time";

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

/** Who paused all of their agents. The version before this one doesn't know it, so a rollback ends every pause. */
export const pauses = pgTable("pauses", {
  userId: text("user_id").primaryKey(),
  since: time("since").notNull().defaultNow(),
});
