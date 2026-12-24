import { expect, test } from "bun:test";
import { dirname, join } from "node:path";
import mayImport from "../apps/mcp/may-import.json";

/**
 * What each folder of the site may import, from `apps/mcp/may-import.json`. An
 * entry allows a whole folder, such as `db`, or one file, such as `db/agents`.
 * `app` holds the pages and routes, which put everything together, so it may
 * import all of it, and nothing may import it.
 */
const LISTED: Record<string, string[]> = mayImport;

const ROOT = join(import.meta.dir, "..");
const NOT_OURS = /(^|\/)(node_modules|\.next|dist|built|export)\/|\.d\.ts$/;
const IMPORTS = /(?:\bfrom|\bimport)\s*\(?\s*"([^"]+)"/g;

interface Import {
  readonly file: string;
  /** `db/agents`, `packages/github`, or a package from elsewhere as it's written. */
  readonly to: string;
}

const filesIn = (folder: string) =>
  [
    ...new Bun.Glob("**/*.{ts,tsx}").scanSync({
      cwd: join(ROOT, folder),
      dot: true,
    }),
  ].filter((file) => !NOT_OURS.test(file));

async function importsIn(folder: string): Promise<Import[]> {
  const found: Import[] = [];
  for (const file of filesIn(folder)) {
    const text = await Bun.file(join(ROOT, folder, file)).text();
    for (const [, name = ""] of text.matchAll(IMPORTS)) {
      const to = name.startsWith(".")
        ? join(dirname(file), name)
        : name.replace(/^@agent-tools\//, "packages/");
      found.push({ file, to });
    }
  }
  return found;
}

/** `db` of `db/agents.ts`, and `jobs` of `jobs.ts`. */
const partOf = (path: string) =>
  path.split("/")[0]?.replace(/\.tsx?$/, "") ?? "";

const allows = (entry: string, to: string) =>
  to === entry || to.startsWith(`${entry}/`);

const site = await importsIn("apps/mcp");
const parts = new Set(filesIn("apps/mcp").map(partOf));
parts.delete("app");

/** Imports that cross from one part of the site to another, or to a package. `internal` is for everyone. */
const crossing = site.filter(
  ({ file, to }) =>
    partOf(file) !== "app" &&
    partOf(file) !== partOf(to) &&
    !allows("packages/internal", to) &&
    (to.startsWith("packages/") || parts.has(partOf(to)) || allows("app", to)),
);

test("a folder of the site only imports what it's listed with", () => {
  const refused = crossing.filter(
    ({ file, to }) => !LISTED[partOf(file)]?.some((entry) => allows(entry, to)),
  );
  expect(refused.map(({ file, to }) => `${file} imports ${to}`)).toEqual([]);
});

test("the list names every folder, and nothing that isn't used", () => {
  expect(Object.keys(LISTED).sort()).toEqual([...parts].sort());
  const unused = Object.entries(LISTED).flatMap(([part, entries]) =>
    entries
      .filter(
        (entry) =>
          !crossing.some(
            ({ file, to }) => partOf(file) === part && allows(entry, to),
          ),
      )
      .map((entry) => `${part}: ${entry}`),
  );
  expect(unused).toEqual([]);
});

test("a package imports no other package than internal, except the catalog", async () => {
  const packages = new Bun.Glob("*/package.json").scan(join(ROOT, "packages"));
  const refused: string[] = [];
  for await (const path of packages) {
    const name = dirname(path);
    if (name === "catalog") continue;
    for (const { file, to } of await importsIn(`packages/${name}`)) {
      const isOwn = !to.startsWith("packages/") && !to.startsWith("..");
      const isInternal = name !== "internal" && allows("packages/internal", to);
      if (!isOwn && !isInternal) refused.push(`${name}/${file} imports ${to}`);
    }
  }
  expect(refused).toEqual([]);
});
