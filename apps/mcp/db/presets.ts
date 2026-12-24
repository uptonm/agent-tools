import type { PartId } from "@agent-tools/internal";
import { and, asc, eq, ne, notExists, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { fillIn, levelsFrom } from "../access/levels";
import { firstPresets, type NewPreset } from "../access/presets";
import { db } from "./client";
import { givenPresets, presets } from "./schema/presets";

export interface Preset extends NewPreset {
  readonly id: string;
  /** Off in it, because Agent Tools didn't have them when it was saved. */
  readonly newer: readonly PartId[];
}

const one = (userId: string, id: string) =>
  and(eq(presets.userId, userId), eq(presets.id, id));

function openPreset(row: typeof presets.$inferSelect): Preset {
  const { id, name, about } = row;
  const saved = levelsFrom(row.levels);
  const levels = fillIn(saved);
  const newer = [...levels.keys()].filter((part) => !saved.has(part));
  return { id, name, about, levels, newer };
}

/** With a level for everything, so that what comes later is known to be newer. */
const rowFor = (userId: string, { name, about, levels }: NewPreset) => ({
  userId,
  name,
  about,
  levels: Object.fromEntries(fillIn(levels)),
});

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
