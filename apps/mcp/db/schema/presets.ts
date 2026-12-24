import type { Level, PartId } from "@agent-tools/internal";
import { sql } from "drizzle-orm";
import { json, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { time } from "./time";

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
