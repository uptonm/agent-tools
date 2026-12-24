import { expect, test } from "bun:test";
import { dirname, join } from "node:path";
import mayImport from "../apps/mcp/may-import.json";
import { filesIn, type Import, importsIn, importsOf, nameOf } from "./imports";

/**
 * What each folder of the site may import, from `apps/mcp/may-import.json`. An
 * entry allows a whole folder, such as `db`, or one file, such as `db/agents`.
 * `app` holds the pages and routes, which put everything together, so it may
 * import all of it, and nothing may import it.
 */
const LISTED: Record<string, string[]> = mayImport;

const PACKAGES = join(import.meta.dir, "../packages");

/**
 * Each is only for who names it, and a page can't: neither `db` nor being in
 * `app` is enough. Whoever has one of these can save an answer that only the
 * owner may give, and then it's carried out.
 */
const ONLY_BY_NAME = ["db/decisions", "db/schema/decisions"];

/** `db` of `db/agents.ts`, and `jobs` of `jobs.ts`. */
const partOf = (path: string) => nameOf(path.split("/")[0] ?? "");

const allows = (entry: string, to: string) =>
  to === entry || (to.startsWith(`${entry}/`) && !ONLY_BY_NAME.includes(to));

const site = await importsIn("apps/mcp");
const parts = new Set(filesIn("apps/mcp").map(partOf));
parts.delete("app");

/** Whether it crosses from one part of the site to another, to a package, or out of the site by a path. `internal` is for everyone. */
function crosses({ file, to }: Import): boolean {
  if (ONLY_BY_NAME.includes(to)) return nameOf(file) !== "db/decisions";
  return (
    partOf(file) !== "app" &&
    partOf(file) !== partOf(to) &&
    !allows("packages/internal", to) &&
    (/^(packages|app|\.\.)(\/|$)/.test(to) || parts.has(partOf(to)))
  );
}

const crossing = site.filter(crosses);

const refusedIn = (imports: Import[]) =>
  imports
    .filter(crosses)
    .filter(
      ({ file, to }) =>
        !LISTED[partOf(file)]?.some((entry) => allows(entry, to)),
    )
    .map(({ file, to }) => `${file} imports ${to}`);

test("a folder of the site only imports what it's listed with", () => {
  expect(refusedIn(site)).toEqual([]);
});

test("only decisions and jobs get to what saves an answer", () => {
  const from = (file: string, name: string) =>
    refusedIn(importsOf(file, `import { saveAnswer } from "${name}";`));
  for (const [file, name] of [
    ["calls/run-tool.ts", "../db/decisions"],
    ["calls/run-tool.ts", "../db/decisions.ts"],
    ["calls/run-tool.ts", "../db/schema/decisions"],
    // `db` has other files that everybody may import.
    ["db/agents.ts", "./decisions"],
    ["inbox/list.ts", "../db/decisions.js"],
    ["app/api/mcp/route.ts", "../../../db/decisions"],
    ["app/(modules)/approvals/inbox.tsx", "../../../db/decisions"],
  ] as const) {
    expect([file, name, from(file, name)]).toEqual([
      file,
      name,
      [expect.stringContaining("decisions")],
    ]);
  }
  expect(from("jobs.ts", "./db/decisions")).toEqual([]);
  expect(from("calls/run-tool.ts", "../db/approvals.ts")).toEqual([]);
  // One that nobody listed is refused however it's written.
  expect(from("server/time.ts", "../access/index.ts")).toHaveLength(1);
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
  const packages = new Bun.Glob("*/package.json").scan(PACKAGES);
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
