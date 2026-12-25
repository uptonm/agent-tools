import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import mayImport from "../apps/mcp/may-import.json";
import {
  codeIn,
  filesIn,
  type Import,
  importsOf,
  nameOf,
  UNKNOWN,
} from "./imports";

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
const ONLY_BY_NAME = [
  "db/decisions",
  "db/schema/decisions",
  // It gives out the sign-in that starts agents on the owner's machine.
  "kept-sign-in",
];

/** `db` of `db/agents.ts`, and `jobs` of `jobs.ts`. */
const partOf = (path: string) => nameOf(path.split("/")[0] ?? "");

const allows = (entry: string, to: string) =>
  to === entry || (to.startsWith(`${entry}/`) && !ONLY_BY_NAME.includes(to));

const site = await importsOf(await codeIn("apps/mcp"));
const parts = new Set(filesIn("apps/mcp").map(partOf));
parts.delete("app");

/** Whether it crosses from one part of the site to another, to a package, or out of the site by a path. `internal` is for everyone, and nobody can say where a path leads that isn't written down. */
function crosses({ file, to }: Import): boolean {
  if (to === UNKNOWN) return true;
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

test("only decisions and jobs get to what saves an answer", async () => {
  const from = async (file: string, name: string) =>
    refusedIn(
      await importsOf({ [file]: `import { saveAnswer } from "${name}";` }),
    );
  for (const [file, name] of [
    ["calls/run-tool.ts", "../db/decisions"],
    ["calls/run-tool.ts", "../db/decisions.ts"],
    ["calls/run-tool.ts", "../db/schema/decisions"],
    // `db` has other files that everybody may import.
    ["db/agents.ts", "./decisions"],
    ["inbox/list.ts", "../db/decisions.js"],
    ["calls/run-tool.mts", "../db/decisions.ts?owner"],
    ["calls/run-tool.ts", "../db/\\u0064ecisions"],
    ["app/api/mcp/route.ts", "../../../db/decisions"],
    ["app/(modules)/approvals/inbox.tsx", "../../../db/decisions"],
  ] as const) {
    expect([file, name, await from(file, name)]).toEqual([
      file,
      name,
      [expect.stringContaining("decisions")],
    ]);
  }
  expect(await from("jobs.ts", "./db/decisions")).toEqual([]);
  expect(await from("calls/run-tool.ts", "../db/approvals.ts")).toEqual([]);
  // One that nobody listed is refused however it's written.
  expect(await from("server/time.ts", "../access/index.ts")).toHaveLength(1);
});

test("only who is named gets to the kept sign-in, and no page does", async () => {
  const from = async (file: string, name: string) =>
    refusedIn(
      await importsOf({ [file]: `import { readKeptSignIn } from "${name}";` }),
    );
  for (const [file, name] of [
    ["calls/run-tool.ts", "../kept-sign-in"],
    ["home-box/call.ts", "../kept-sign-in.ts"],
    ["jobs.ts", "./kept-sign-in"],
    ["app/api/clock/route.ts", "../../../kept-sign-in"],
    ["app/(modules)/connectors/actions.ts", "../../../kept-sign-in"],
  ] as const) {
    expect([file, await from(file, name)]).toEqual([
      file,
      [expect.stringContaining("kept-sign-in")],
    ]);
  }
  expect(await from("connect/oauth.ts", "../kept-sign-in")).toEqual([]);
  const named = Object.keys(LISTED).filter((part) =>
    LISTED[part]?.includes("kept-sign-in"),
  );
  expect(named).toEqual(["connect"]);
});

test("sees an import however it's written, and refuses what it can't read", async () => {
  const seen = async (text: string) =>
    (await importsOf({ "calls/x.ts": text })).map(({ to }) => to);
  for (const text of [
    'import { x } from /* the table */ "../db/decisions";',
    'import {\n  x, // from "nowhere"\n} from "../db/decisions";',
    "import * as store from '../db/decisions';",
    'import "../db/decisions";',
    'import type { X } from "../db/decisions";',
    'import store = require("../db/decisions");',
    'export * from "../db/decisions";',
    'export { x as y } from "../db/decisions";',
    'const x = () => import("../db/decisions");',
    "const x = () => import(/* later */ `../db/decisions`);",
    'const x = require("../db/decisions");',
    'let x: import("../db/decisions").X;',
  ]) {
    expect([text, await seen(text)]).toEqual([text, ["db/decisions"]]);
  }
  for (const text of [
    'const where = ["..", "db"].join("/"); await import(where);',
    // biome-ignore lint/suspicious/noTemplateCurlyInString: it's code
    "await import(`../db/${name}`);",
    'await import("../db/" + name);',
    "require(where);",
    'const load = require; load("../db/decisions");',
    'const load = import.meta.require; load("../db/decisions");',
  ]) {
    expect([text, await seen(text)]).toEqual([text, [UNKNOWN]]);
    for (const file of ["calls/x.ts", "app/(modules)/x.tsx", "jobs.ts"]) {
      expect(refusedIn(await importsOf({ [file]: text }))).toEqual([
        `${file} imports ${UNKNOWN}`,
      ]);
    }
  }
  // Another way to get a `require`.
  expect(
    await seen(
      'import { createRequire } from "node:module";\ncreateRequire(here)(where);',
    ),
  ).toContain(UNKNOWN);
  // It's not an import when it's only written about.
  expect(await seen('// import "x"\nconst x = \'import "x"\';')).toEqual([]);
});

test("skips no file of ours", async () => {
  const root = await mkdtemp(join(tmpdir(), "imports-"));
  try {
    const ours = [
      "app/api/design-kit/export/route.ts",
      "app/design-kit/built/page.tsx",
      "app/.next/route.js",
      "calls/x.mts",
      "calls/x.cts",
      "calls/x.jsx",
    ];
    const others = [".next/x.js", "node_modules/a/x.js", "next-env.d.ts"];
    for (const file of [...ours, ...others]) {
      await Bun.write(join(root, "apps/mcp", file), "");
    }
    expect(filesIn("apps/mcp", root).sort()).toEqual(ours.sort());
  } finally {
    await rm(root, { recursive: true });
  }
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
    for (const { file, to } of await importsOf(
      await codeIn(`packages/${name}`),
    )) {
      const isOwn = !to.startsWith("packages/") && !to.startsWith("..");
      const isInternal = name !== "internal" && allows("packages/internal", to);
      if (!isOwn && !isInternal) refused.push(`${name}/${file} imports ${to}`);
    }
  }
  expect(refused).toEqual([]);
});
