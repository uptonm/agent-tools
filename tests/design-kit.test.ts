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

test("the safe-area tokens reach the header, bottom menu and landscape content", async () => {
  const app = join(import.meta.dir, "../apps/mcp");
  const [kit, pageHeader, tabBar, shell, lonePage] = await Promise.all([
    Bun.file(join(BUILT, "kit.css")).text(),
    Bun.file(join(app, "design/page-header.module.css")).text(),
    Bun.file(join(app, "frame/tab-bar.module.css")).text(),
    Bun.file(join(app, "frame/shell.module.css")).text(),
    Bun.file(join(app, "design/lone-page.module.css")).text(),
  ]);
  for (const edge of ["top", "bottom", "left", "right"]) {
    expect(kit).toContain(
      `--safe-area-${edge}: env(safe-area-inset-${edge}, 0px);`,
    );
  }
  expect(pageHeader).toContain("padding: var(--safe-area-top)");
  expect(tabBar).toMatch(/padding:[^;]*var\(--safe-area-bottom\)/);
  expect(shell).toMatch(
    /padding: 0 var\(--safe-area-right\) 0 var\(--safe-area-left\)/,
  );
  expect(lonePage).toContain("height: calc(56px + var(--safe-area-top))");
  expect(lonePage).toContain("padding-bottom: var(--safe-area-bottom)");
});
