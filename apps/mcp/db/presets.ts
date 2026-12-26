import { type PartId, partsOf } from "@agent-tools/internal";
import { and, asc, eq, ne, notExists, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { levelOfPart, lowerTo } from "../access/older-levels";
import type { Permissions } from "../access/permissions";
import { fillIn, firstPresets, type NewPreset } from "../access/presets";
import { toolboxes } from "../toolboxes";
import { db } from "./client";
import { givenPresets, presets, type SavedPermissions } from "./schema/presets";

export interface Preset extends NewPreset {
  readonly id: string;
  /** Off in it, because Agent Tools didn't have them when it was saved. */
  readonly newer: readonly PartId[];
}

const one = (userId: string, id: string) =>
  and(eq(presets.userId, userId), eq(presets.id, id));

const entriesOf = <Key extends string, Value>(
  named: Partial<Record<Key, Value>>,
) => Object.entries(named) as [Key, Value][];

/** Which part each tool of this version belongs to. */
const partOfEachTool = () =>
  new Map(
    toolboxes
      .flatMap(partsOf)
      .flatMap(({ id, tools }) => tools.map(({ name }) => [name, id] as const)),
  );

/**
 * An older version saves only levels. Where it saved another one since, the
 * lowest counts. One that knows tools, but not a part that came later, saves
 * the preset without that part's columns and leaves its custom tools in: those
 * are off like their part.
 */
function readPermissions({
  permissions,
  levels,
}: Pick<typeof presets.$inferSelect, "permissions" | "levels">): Permissions {
  const {
    columns = {},
    tools = {},
    toolVersions,
    groups,
    levels: before = {},
  } = permissions ?? {};
  const changed = entriesOf(columns).flatMap(([part]) => {
    const level = levels[part] ?? "off";
    return level === before[part] ? [] : [[part, level] as const];
  });
  const parts = partOfEachTool();
  // A name that this version doesn't know stays: a newer one has the tool, and
  // without its own setting it would follow its column there, which can be more.
  const isOfNewerPart = (tool: string) => {
    const part = parts.get(tool);
    return part !== undefined && !(part in columns);
  };
  return lowerTo(new Map(changed), {
    columns: new Map(entriesOf(columns)),
    ...(toolVersions && { toolVersions: new Map(entriesOf(toolVersions)) }),
    ...(groups && { groups: new Map(entriesOf(groups)) }),
    tools: new Map(entriesOf(tools).filter(([tool]) => !isOfNewerPart(tool))),
  });
}

function openPreset(row: typeof presets.$inferSelect): Preset {
  const { id, name, about } = row;
  const saved = readPermissions(row);
  const permissions = fillIn(saved);
  const newer = [...permissions.columns.keys()].filter(
    (part) => !saved.columns.has(part),
  );
  return { id, name, about, permissions, newer };
}

/** With columns for everything, so that what comes later is known to be newer. */
function rowFor(userId: string, { name, about, permissions }: NewPreset) {
  const { columns, tools, toolVersions, groups } = fillIn(permissions);
  const levels: SavedPermissions["levels"] = Object.fromEntries(
    toolboxes
      .flatMap(partsOf)
      .map((part) => [part.id, levelOfPart(part, permissions)]),
  );
  const saved: SavedPermissions = {
    columns: Object.fromEntries(columns),
    tools: Object.fromEntries(tools),
    ...(toolVersions && { toolVersions: Object.fromEntries(toolVersions) }),
    ...(groups && { groups: Object.fromEntries(groups) }),
    levels,
  };
  return { userId, name, about, permissions: saved, levels };
}

/** Adds the ones that come with Agent Tools. One with a name that the owner uses is left out. */
export async function addFirstPresets(
  userId: string,
  database: Pick<ReturnType<typeof db>, "insert"> = db(),
): Promise<void> {
  const rows = firstPresets().map((preset, index) => ({
    ...rowFor(userId, preset),
    // They're listed by it, and this keeps their order.
    createdAt: sql`now() + ${index} * interval '1 microsecond'`,
  }));
  await database.insert(presets).values(rows).onConflictDoNothing();
}

/** Once for each owner. Those who press at the same time wait for the first. */
async function giveFirstPresets(userId: string): Promise<void> {
  await db().transaction(async (transaction) => {
    const given = await transaction
      .insert(givenPresets)
      .values({ userId })
      .onConflictDoNothing()
      .returning();
    if (given.length > 0) await addFirstPresets(userId, transaction);
  });
}

const readPresets = (userId: string) =>
  db()
    .select()
    .from(presets)
    .where(eq(presets.userId, userId))
    .orderBy(asc(presets.createdAt));

/** All of an owner's, the oldest first. None once they deleted the last one. */
export async function listPresets(userId: string): Promise<Preset[]> {
  let rows = await readPresets(userId);
  if (rows.length === 0) {
    await giveFirstPresets(userId);
    rows = await readPresets(userId);
  }
  return rows.map(openPreset);
}

export async function findPreset(
  userId: string,
  id: string,
): Promise<Preset | undefined> {
  const [row] = await db().select().from(presets).where(one(userId, id));
  return row && openPreset(row);
}

export async function addPreset(
  userId: string,
  preset: NewPreset,
): Promise<"saved" | "name taken"> {
  await giveFirstPresets(userId);
  const added = await db()
    .insert(presets)
    .values(rowFor(userId, preset))
    .onConflictDoNothing()
    .returning({ id: presets.id });
  return added.length > 0 ? "saved" : "name taken";
}

/** Changes no agent: each has a copy. */
export async function changePreset(
  userId: string,
  id: string,
  preset: NewPreset,
): Promise<"saved" | "name taken" | "gone"> {
  const other = alias(presets, "other");
  const sameName = db()
    .select({ id: other.id })
    .from(other)
    .where(
      and(
        eq(other.userId, userId),
        ne(other.id, id),
        sql`lower(${other.name}) = lower(${preset.name})`,
      ),
    );
  const changed = await db()
    .update(presets)
    .set(rowFor(userId, preset))
    .where(and(one(userId, id), notExists(sameName)))
    .returning({ id: presets.id });
  if (changed.length > 0) return "saved";
  return (await findPreset(userId, id)) ? "name taken" : "gone";
}

/** Changes no agent either. */
export async function deletePreset(userId: string, id: string): Promise<void> {
  await db().delete(presets).where(one(userId, id));
}
