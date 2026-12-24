import { expect, test } from "bun:test";
import { join } from "node:path";
import { Glob } from "bun";

const PACKAGES = join(import.meta.dir, "../packages");
const IMPORT = /(?:from|import|import\()\s*["']([^"']+)["']/g;

/** What the files of each package import from other packages here. */
async function importsBetweenPackages(): Promise<string[]> {
  const found: string[] = [];
  const files = new Glob("*/**/*.ts").scan({ cwd: PACKAGES });
  for await (const file of files) {
    const [own = ""] = file.split("/");
    if (file.includes("node_modules/") || own === "catalog") continue;
    const source = await Bun.file(join(PACKAGES, file)).text();
    for (const [, path = ""] of source.matchAll(IMPORT)) {
      const other = path.startsWith(".")
        ? join(file, "..", path).split("/")[0]
        : path.match(/^@agent-tools\/([^/]+)/)?.[1];
      if (other && other !== own) found.push(`${file}: ${other}`);
    }
  }
  return found;
}

test("connectors import nothing from each other", async () => {
  const found = await importsBetweenPackages();
  expect(found.length).toBeGreaterThan(100);
  expect(found.filter((each) => !each.endsWith(": internal"))).toEqual([]);
  expect(found.filter((each) => each.startsWith("internal/"))).toEqual([]);
});
