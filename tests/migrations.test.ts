import { expect, test } from "bun:test";
import { join } from "node:path";

const MIGRATIONS = join(import.meta.dir, "../apps/mcp/db/migrations");

test("every migration is newer than the one before it", async () => {
  const journal = Bun.file(join(MIGRATIONS, "meta/_journal.json"));
  const { entries }: { entries: { idx: number; tag: string; when: number }[] } =
    await journal.json();
  // Drizzle runs only what's newer than the last one that ran. An older one, as after a merge of two branches, would be skipped without a word.
  expect(entries.map(({ tag }) => tag)).toEqual(
    entries.toSorted((a, b) => a.when - b.when).map(({ tag }) => tag),
  );
  expect(new Set(entries.map(({ when }) => when)).size).toBe(entries.length);
  // The numbers in the names count up, so two branches can't both have the same one.
  expect(entries.map(({ tag }) => Number(tag.slice(0, 4)))).toEqual(
    entries.map((_, at) => at),
  );
  expect(entries.map(({ idx }) => idx)).toEqual(entries.map((_, at) => at));
});
