import { expect, test } from "bun:test";
import { codeIn, type Import, importsOf, nameOf } from "./imports";

// The owner presses a button, or the delegated approvals gateway answers for them.

const DECIDE = "decisions/decide";
const DELEGATED = "inbox/answer imports it";
const PAGES = "app/(modules)/";

/**
 * Every way to an answer that isn't a button on a page. Only an action that a
 * button calls may answer: with a page that did, opening a link would be
 * enough. Both ask for the owner, and a page's other files are parts of it. A
 * route next to it isn't a page.
 */
function waysIn(
  code: Readonly<Record<string, string>>,
  imports: readonly Import[],
): string[] {
  const files = new Map(
    Object.keys(code).map((file) => [nameOf(file), [] as string[]]),
  );
  for (const { file, to } of imports) files.get(nameOf(file))?.push(to);
  const those = (is: (file: string) => boolean) =>
    Object.keys(code)
      .filter((file) => file.startsWith(PAGES) && is(file))
      .map(nameOf)
      .filter((name) => !name.endsWith("/route"));
  // Next runs one of these when a button is pressed, and a page when it's opened.
  const actions = new Set(
    those((file) => code[file]?.startsWith('"use server";') === true),
  );
  const pages = new Set([
    ...actions,
    ...those((file) => /\/(page|layout)\.tsx$/.test(file)),
  ]);
  const imported = new Set([...files.values()].flat());
  // What nobody imports is where a request comes in.
  const isPart = (name: string) =>
    name.startsWith(PAGES) && imported.has(name) && !name.endsWith("/route");
  const ways: string[] = [];
  for (const [start, to] of files) {
    if (actions.has(start) || start === DECIDE) continue;
    if (to.includes(DECIDE)) ways.push(`${start} imports it`);
    if (pages.has(start) || isPart(start)) continue;
    const reached = new Set([start]);
    for (const name of reached) {
      for (const next of files.get(name) ?? []) reached.add(next);
    }
    const page = [...reached].find((name) => pages.has(name));
    if (page) ways.push(`${start} gets to ${page}`);
  }
  return ways;
}

test("only the owner's buttons and the delegated approvals gateway can answer", async () => {
  const site = await codeIn("apps/mcp");
  const imports = await importsOf(site);
  expect(Object.keys(site)).toContain(`${DECIDE}.ts`);
  expect(waysIn(site, imports)).toEqual([DELEGATED]);
  // And nobody hands on what saves one. tests/may-import.test.ts says who else gets to the table.
  const saves = Object.keys(site).filter((file) =>
    /\b(saveAnswer|resumeStuck)\b/.test(site[file] ?? ""),
  );
  expect(saves.sort()).toEqual(["db/decisions.ts", `${DECIDE}.ts`]);

  // It does see the ones that there could be.
  const at = (path: string) => `import { answer } from "${path}";`;
  const route = `${PAGES}approvals/export/route.ts`;
  const actions = `${PAGES}approvals/decisions/actions`;
  const added: [file: string, text: string, way: string][] = [
    ["calls/x.ts", at("../decisions/decide"), "calls/x imports it"],
    ["calls/x.ts", at("../decisions/decide.ts"), "calls/x imports it"],
    ["decisions/x.ts", 'export * from "./decide";', "decisions/x imports it"],
    [route, at("../../../../decisions/decide"), `${nameOf(route)} imports it`],
    [
      route,
      `"use server";\n${at("../../../../decisions/decide")}`,
      `${nameOf(route)} imports it`,
    ],
    [
      route,
      'import { sayYes } from "../decisions/actions";',
      `${nameOf(route)} gets to ${actions}`,
    ],
    [
      route,
      'import { OneDecision } from "../decisions/one";',
      `${nameOf(route)} gets to ${actions}`,
    ],
    [
      `${PAGES}approvals/x.tsx`,
      at("../../../decisions/decide"),
      `${PAGES}approvals/x imports it`,
    ],
    [
      "app/api/x/route.ts",
      at("../../../decisions/decide"),
      "app/api/x/route imports it",
    ],
    // Opening these would answer.
    [
      `${PAGES}x/page.tsx`,
      at("../../../decisions/decide"),
      `${PAGES}x/page imports it`,
    ],
    [
      `${PAGES}x/layout.tsx`,
      at("../../../decisions/decide"),
      `${PAGES}x/layout imports it`,
    ],
    [
      `${PAGES}x/page.tsx`,
      `${at("../../../decisions/decide")}\nasync function yes() {\n  "use server";\n}`,
      `${PAGES}x/page imports it`,
    ],
    // A second file with the same name doesn't hide the first one.
    [
      "calls/run-tool.mts",
      at("../decisions/decide"),
      "calls/run-tool imports it",
    ],
  ];
  for (const [file, text, way] of added) {
    const others = imports.filter((each) => each.file !== file);
    expect(
      waysIn({ ...site, [file]: text }, [
        ...others,
        ...(await importsOf({ [file]: text })),
      ]).sort(),
    ).toEqual([DELEGATED, way].sort());
  }
});
