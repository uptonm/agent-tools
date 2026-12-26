import { expect, test } from "bun:test";
import { join } from "node:path";

/** Codex stops reading here, and says nothing about it. Most of the queue's workers can run on it. */
const MOST_BYTES = 32 * 1024;

test("the guide for agents is short enough that every agent reads all of it", () => {
  const { size } = Bun.file(join(import.meta.dir, "../AGENTS.md"));
  // Too long? Move a section that few need into a file under docs/, and link to it.
  expect(size).toBeLessThan(MOST_BYTES);
});
