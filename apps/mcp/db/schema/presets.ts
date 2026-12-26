import type { PartId, Setting } from "@agent-tools/internal";
import { sql } from "drizzle-orm";
import { json, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { Level } from "../../access/older-levels";
import type { ApiGroupSetting, Columns } from "../../access/permissions";
import { time } from "./time";

type SavedLevels = Partial<Record<PartId, Level>>;

/** What a preset gives. */
export interface SavedPermissions {
  /** What it has no columns for is newer than the preset, and off in it. */
  readonly columns: Partial<Record<PartId, Columns>>;
  /** The custom tools. */
  readonly tools: Readonly<Record<string, Setting>>;
  readonly toolVersions?: Readonly<Record<string, number>>;
  readonly groups?: Readonly<Record<string, ApiGroupSetting>>;
  /** What was saved in `levels` with it. Another one there now is from an older version. */
  readonly levels: SavedLevels;
}

/** Permissions to start an agent with. They're copied, so a row never says which agents got them. */
export const presets = pgTable(
  "presets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    /** What it's for, in the owner's words. */
    about: text("about").notNull(),
    /** Null in one that an older version made. That one is off as a whole here. */
    permissions: json("permissions").$type<SavedPermissions>(),
    /** Replaced by `permissions`. Still written, because a rollback brings back a version that reads it. */
    levels: json("levels").$type<SavedLevels>().notNull(),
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
