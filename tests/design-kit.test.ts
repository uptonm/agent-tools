import { expect, test } from "bun:test";
import { join } from "node:path";
import { build } from "@agent-tools/design-kit/build";

const BUILT = join(import.meta.dir, "../packages/design-kit/built");

test("what the app imports is what the export gives", async () => {
  const files = await build();
  const paths = await Array.fromAsync(new Bun.Glob("**").scan(BUILT));
  expect(paths.toSorted()).toEqual([...files.keys()].toSorted());
  for (const [path, content] of files) {
    const built = await Bun.file(join(BUILT, path)).bytes();
    // Run: bun run build:kit
    expect({ path, isSame: Buffer.from(content).equals(built) }).toEqual({
      path,
      isSame: true,
    });
  }
});
