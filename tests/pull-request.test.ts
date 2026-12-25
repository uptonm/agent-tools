import { expect, test } from "bun:test";
import { chmod, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";
import {
  ANY_ATTACHMENT,
  filesIn,
  layOut,
  nameRest,
  withAddresses,
} from "../scripts/pull-request/blocks";
import { withoutChance, withoutPaths } from "../scripts/pull-request/chance";
import { problemsOf } from "../scripts/pull-request/check";
import {
  changedLines,
  compareLines,
} from "../scripts/pull-request/coverage/compare";
import { countIn } from "../scripts/pull-request/coverage/count";
import { joinRuns, linesOf } from "../scripts/pull-request/coverage/lines";
import { readLog, TEST } from "../scripts/pull-request/coverage/measure";
import { nameFiles, rangesOf } from "../scripts/pull-request/coverage/write";
import { READS_THE_TEXT } from "../scripts/pull-request/github";
import {
  anchorOf,
  findSection,
  issuesIn,
  placesIn,
  writeLinks,
} from "../scripts/pull-request/links";
import { compareOutput } from "../scripts/pull-request/output/compare";
import { cutFor, joinClose } from "../scripts/pull-request/pictures/compare";
import { PAGES } from "../scripts/pull-request/pictures/pages";
import { NO_PAGE } from "../scripts/pull-request/pictures/shot";
import { writeComparison } from "../scripts/pull-request/pictures/write";
import { isWhole } from "../scripts/pull-request/runs";
import { sameOrder } from "../scripts/pull-request/same-order";
import {
  fill,
  PARTS,
  readText,
  replaceWords,
  type Text,
  writeText,
} from "../scripts/pull-request/template";

const REPO = join(import.meta.dir, "..");
const COMMIT = "1111111111111111111111111111111111111111";
const LATER = "2222222222222222222222222222222222222222";

const PRESETS = findSection("docs/specs/agent-identities.md#presets");
const LINKS = writeLinks(
  [PRESETS],
  [
    { id: "UPT-81", title: "Agents have presets" },
    { id: "UPT-83", title: "Another" },
  ],
  COMMIT,
);

const complete = (commit = COMMIT): Text => ({
  above: "",
  links: fill("", LINKS, commit),
  changes: "An agent starts with a preset.",
  pictures: fill("", "49 pages compared: all the same.", commit),
  coverage: fill("", "86%", commit),
});

test("the template has the four parts, in the order that somebody reads them", async () => {
  expect(PARTS.map(({ id }) => id)).toEqual([
    "links",
    "pictures",
    "changes",
    "coverage",
  ]);
  for (const { hint } of PARTS) expect(hint.length).toBeGreaterThan(20);
  const template = await Bun.file(
    join(REPO, ".github/pull_request_template.md"),
  ).text();
  // As it is when somebody opens a pull request and writes nothing.
  const problems = problemsOf(template, COMMIT);
  expect(problems).toHaveLength(4);
  for (const { title } of PARTS) {
    expect(problems.join("\n")).toContain(`"${title}" is missing`);
  }
});

test("a complete text passes, and it stays the same when it's read and written again", () => {
  const body = writeText(complete());
  expect(problemsOf(body, COMMIT)).toEqual([]);
  expect(writeText(readText(body))).toBe(body);
  // As GitHub returns what somebody typed into its page.
  expect(problemsOf(body.replaceAll("\n", "\r\n"), COMMIT)).toEqual([]);
});

test("the check names each part that's missing", () => {
  for (const { id, title } of PARTS) {
    const body = writeText({ ...complete(), [id]: "<!-- nothing yet -->" });
    const [problem, ...others] = problemsOf(body, COMMIT);
    expect(problem).toStartWith(`"${title}" is missing.`);
    expect(others).toEqual([]);
  }
  expect(problemsOf("", COMMIT)).toHaveLength(4);
});

test("the check wants a section and an issue that exist", () => {
  const withLinks = (links: string) =>
    problemsOf(writeText({ ...complete(), links }), COMMIT).join("\n");
  expect(withLinks("UPT-81")).toContain("no link to a section of a spec");
  expect(withLinks("UPT-81")).toContain("no link to an issue");
  expect(withLinks(LINKS.replace("#presets", "#nothing"))).toContain(
    'docs/specs/agent-identities.md has no section "nothing"',
  );
  expect(withLinks(LINKS.replace("agent-identities.md#", "none.md#"))).toMatch(
    /none\.md isn't a spec/,
  );
  // By hand, without what the command writes around it.
  expect(withLinks(LINKS)).toBe("");
});

test("the check notices when the proof is for an older commit", () => {
  const problems = problemsOf(writeText(complete()), LATER);
  expect(problems).toHaveLength(3);
  expect(problems[0]).toContain("was made for 1111111, and this is 2222222");
});

test("the check wants pictures that show for everybody who may see them", () => {
  const withPictures = (pictures: string) =>
    problemsOf(writeText({ ...complete(), pictures }), COMMIT).join("\n");
  const kept = `https://github.com/uptonm/agent-tools/blob/${COMMIT}/a.webp?raw=true`;
  const good = `<table><tr><td><img src="${ANY_ATTACHMENT}" alt="Agents" width="440"></td></tr></table>\n\n![Agents](${ANY_ATTACHMENT})`;
  expect(withPictures(good)).toBe("");
  for (const bad of [
    `<img src="${kept}" alt="Agents" width="440">`,
    `<img alt="Agents"\n src='${kept}'>`,
    `![Agents](${kept})`,
    `![Agents](${kept} "Agents")`,
    // GitHub leaves both of these without an address that works for everybody.
    `<picture><source srcset="${ANY_ATTACHMENT}"><img src="${ANY_ATTACHMENT}"></picture>`,
    `![Agents](${ANY_ATTACHMENT}#gh-dark-mode-only)`,
  ]) {
    expect(withPictures(`${good}\n\n${bad}`)).toContain("A picture only shows");
  }
  expect(withPictures(`![a](${kept}) ![b](${kept}&b)`)).toContain(
    `${kept}, and 1 more. Each`,
  );
  // A link to a file is fine, and so is a text about pictures.
  expect(withPictures(`[The page](${kept})`)).toBe("");
  expect(
    withPictures(`\`![a](b.png)\`\n\n~~~~diff\n- <img src="b.png">\n~~~~`),
  ).toBe("");
});

test("the step in CI fails without a part, before anything is installed", async () => {
  const check = async (body: string | null) => {
    const child = Bun.spawn(
      ["bun", join(REPO, "scripts/pull-request/check.ts")],
      {
        cwd: REPO,
        stdin: Buffer.from(JSON.stringify({ body, head: { sha: COMMIT } })),
        stdout: "pipe",
      },
    );
    return {
      code: await child.exited,
      text: await new Response(child.stdout).text(),
    };
  };
  expect(await check(writeText(complete()))).toEqual({ code: 0, text: "" });
  const { code, text } = await check(null);
  expect(code).toBe(1);
  expect(text.match(/^::error::/gm)).toHaveLength(4);

  const ci = await Bun.file(join(REPO, ".github/workflows/ci.yml")).text();
  expect(ci.indexOf("pull-request/check.ts")).toBeGreaterThan(0);
  expect(ci.indexOf("pull-request/check.ts")).toBeLessThan(
    ci.indexOf("bun ci"),
  );
});

test("the command replaces only what it made itself", () => {
  const first = `Before it.\n\n${fill("", "Old", COMMIT)}\n\nAfter it.`;
  const second = fill(first, "New", LATER);
  expect(second).toStartWith("Before it.");
  expect(second).toEndWith("After it.");
  expect(second).toContain("New");
  expect(second).not.toContain("Old");
  // A part that somebody wrote by hand stays, below what the command made.
  expect(fill("<!-- pictures: … -->\nBy hand", "Made", COMMIT)).toMatch(
    /Made[\s\S]+By hand$/,
  );
});

test("new words leave what somebody else added", () => {
  const notes = "## Notes\n\n~~~\n## Spec and issues\n~~~";
  const body = `Hello\n\n## What changes\n\nThis\n\n${notes}\n\n## Tests\n\nAll\n`;
  const text = readText(body);
  expect(text.above).toBe("Hello\n\n");
  expect(text.links).toBe("");
  expect(writeText(text)).toBe(body);
  // The note above it, and a heading that the new words don't have.
  const changes = replaceWords(text.changes, "That\n\n## Tests\n\nSome\n");
  expect(changes).toBe(`That\n\n## Tests\n\nSome\n\n${notes}`);
  expect(replaceWords(changes, "That\n\n## Tests\n\nSome\n")).toBe(changes);
  // From before there was a template.
  expect(readText("Fixes a bug").changes).toBe("Fixes a bug\n");
});

test("the links lead to the section at that commit, and never close an issue", () => {
  expect(LINKS).toContain(
    `https://github.com/uptonm/agent-tools/blob/${COMMIT}/docs/specs/agent-identities.md#presets`,
  );
  expect(LINKS).toContain("https://linear.app/uptonm/issue/UPT-81");
  expect(LINKS).not.toMatch(/\b(fix|close|resolve)/i);
  expect(issuesIn(LINKS)).toEqual(["UPT-81", "UPT-83"]);
  expect(placesIn(LINKS)).toEqual(["docs/specs/agent-identities.md#presets"]);
  expect(anchorOf("What's new, in 2 words?")).toBe("whats-new-in-2-words");
  expect(findSection("CONTRIBUTING.md#make-it-with-one-command").title).toBe(
    "Make it with one command",
  );
  for (const place of ["AGENTS.md#track-the-work", "docs/specs/../setup.md#x"])
    expect(() => findSection(place)).toThrow("isn't a spec");
});

test("every page of the site is in the pictures", async () => {
  const app = join(REPO, "apps/mcp/app");
  const routes = [...new Bun.Glob("**/page.tsx").scanSync(app)].map(
    (file) =>
      `/${file
        .replace(/\/?page\.tsx$/, "")
        .split("/")
        .filter((part) => !part.startsWith("("))
        .join("/")}`,
  );
  /** Any row will do, because only the form of the address counts. */
  const database = { query: async () => ({ rows: [{ id: "x" }] }) };
  const paths = await Promise.all(
    PAGES.map(({ path }) =>
      typeof path === "string" ? path : path(database as never),
    ),
  );
  const shown = paths.map((path) => path?.split("?")[0] ?? "");
  const missing = routes.filter((route) => {
    const form = new RegExp(
      `^${route.replaceAll(/\[(\.{3})?[^\]]+\]/g, (_, many) => (many ? ".+" : "[^/]+"))}$`,
    );
    return !shown.some((path) => form.test(path));
  });
  // These two only lead on to another page.
  expect(missing.toSorted()).toEqual(["/", "/connected"]);
  expect(new Set(PAGES.map(({ name }) => name)).size).toBe(PAGES.length);
});

test("what runs in a short test file counts, and what it starts counts too", async () => {
  const folder = await mkdtemp(join(tmpdir(), "count-"));
  const write = (path: string, text: string) =>
    Bun.write(join(folder, path), text);
  await write(
    "packages/one/index.ts",
    `export function one(isBig: boolean) {
  if (isBig) return "big";
  return "small";
}
export const never = () => {
  return 1;
};
`,
  );
  await write(
    "packages/one/start.ts",
    `import { one } from "./index";
one(true);
process.exit();
`,
  );
  await write(
    "one.test.ts",
    `import { expect, test } from "bun:test";
import { one } from "./packages/one/index";
test("small", () => expect(one(false)).toBe("small"));
test("big", () => {
  expect(Bun.spawnSync(["bun", "packages/one/start.ts"]).success).toBe(true);
});
`,
  );
  const out = join(folder, "ran");
  const files = await countIn(folder, out);
  expect(Bun.spawnSync(TEST, { cwd: folder }).success).toBe(true);
  const runs = [...new Bun.Glob("*.json").scanSync(out)].map((name) =>
    Bun.file(join(out, name)).json(),
  );
  expect(runs).toHaveLength(2);
  const path = "packages/one/index.ts";
  const { text = "", map } = files[path] ?? {};
  const ran = joinRuns(await Promise.all(runs)).get(path);
  expect(map && ran && linesOf(text, map, ran)).toEqual({
    tested: [2, 3],
    untested: [6],
  });
  await rm(folder, { recursive: true });
});

test("chance is taken out, and nothing else", () => {
  expect(withoutChance("http://127.0.0.1:38881 and localhost:3000/a")).toBe(
    "http://127.0.0.1:8000 and localhost:8000/a",
  );
  expect(withoutChance("2027-01-14T15:20:33.123Z")).toBe(
    "2027-01-14T15:20:00Z",
  );
  expect(withoutChance('"start": 1799939700009')).toBe(
    '"start": 1799939700000',
  );
  expect(withoutChance("Port 8443, 3 min ago")).toBe("Port 8443, 3 min ago");
});

test("two lists share what's in the same order", () => {
  expect(sameOrder(["a", "b", "c"], ["b", "x", "c"])).toEqual([
    [1, 0],
    [2, 2],
  ]);
  expect(sameOrder([], ["a"])).toEqual([]);
});

test("the CLI's changes are shown once, however many commands have them", () => {
  const help = (tool: string, text: string) => ({
    [`agent-tools ${tool} --help`]: `Does ${tool}\n${text}`,
  });
  const before = {
    "agent-tools linear": "Three tools",
    "agent-tools linear list-teams": "None",
    ...help("linear get-issue", "--confirm  Yes"),
    ...help("linear old-one", "--confirm  Yes"),
    ...help("github get-pull", "--confirm  Yes"),
  };
  const after = {
    "agent-tools linear": "Two tools",
    "agent-tools linear list-teams": "[]",
    ...help("linear get-issue", "--confirm  Do it"),
    ...help("github get-pull", "--confirm  Do it"),
    ...help("google send-mail", "--confirm  Do it"),
  };
  const { summary, blocks } = compareOutput(before, after, "main");
  expect(summary).toContain("4 commands of the CLI compared with `main`");
  expect(summary).toContain("4 print something else");
  expect(blocks.map(({ title }) => title)).toEqual([
    "1 new tool",
    "1 tool gone",
    "<code>agent-tools linear list-teams</code>",
    "<code>agent-tools linear get-issue --help</code> and 1 other command",
    "<code>agent-tools linear</code>",
  ]);
  expect(blocks[3]?.text).toContain("- --confirm  Yes\n+ --confirm  Do it");
  expect(compareOutput(before, before, "main").summary).toContain(
    "all the same",
  );
});

test("the pictures say how many pages are the same", () => {
  const nothing = { pages: 41, differences: [], notCompared: [] };
  expect(writeComparison(nothing, "next")).toEqual({
    summary:
      "**41 pages compared with `next`, each on a desktop and on a phone, with made-up data: all the same.**",
    blocks: [],
  });
  const goesOn = false;
  const { summary, blocks } = writeComparison(
    {
      pages: 41,
      differences: [
        {
          ...{ name: "Moved", size: "phone", kind: "moved", share: 0 },
          ...{ before: "a.webp", after: "a.webp", goesOn },
        },
        {
          ...{ name: "New", size: "phone", kind: "new", share: 1 },
          ...{ after: "b.webp", goesOn: true },
        },
        {
          ...{ name: "Agents", size: "desktop", kind: "changed", share: 0.2 },
          ...{ before: "c.webp", after: "d.webp", goesOn },
        },
      ],
      notCompared: [{ name: "Activity", why: "it answers 500" }],
    },
    "main",
  );
  // What didn't open isn't the same.
  expect(summary).toStartWith("**40 pages compared with `main`");
  expect(summary).toContain("1 is new, 1 looks different");
  expect(summary).toContain("37 look the same");
  expect(summary).toContain("Things only moved on: Moved.");
  expect(summary).toContain("- Activity: it answers 500");
  expect(blocks.map(({ title }) => title)).toEqual(["New", "Agents"]);
  expect(blocks[0]?.text).toContain("only the first part");
  expect(blocks[1]?.text).not.toContain("only the first part");
});

test("marks next to each other become one, and the cut has them all", () => {
  const box = (x: number, y: number) => ({ x, y, width: 10, height: 10 });
  const marks = joinClose([box(0, 0), box(200, 0), box(15, 0)]);
  expect(marks).toHaveLength(2);
  const page = { width: 1280, height: 5000 };
  const cut = cutFor({ marks: [box(600, 2000)], near: [] }, page, "desktop");
  expect(cut).toMatchObject({ y: 1910, height: 190 });
  expect(cutFor({ marks: [], near: [] }, page, "phone")?.height).toBe(900);
});

test("what doesn't fit is only named", () => {
  const blocks = ["a", "b", "c"].map((title) => ({
    title,
    text: `![](kept:${title}.webp)`,
  }));
  const { text, rest } = layOut(blocks, { open: 1, most: 260 });
  expect(text).toStartWith("#### a");
  expect(text).toContain("<summary>b</summary>");
  expect(rest.map(({ title }) => title)).toEqual(["c"]);
  // Only these have to be on GitHub.
  expect(filesIn(`${text}\n${text}`)).toEqual(["a.webp", "b.webp"]);
  expect(withAddresses(text, (file) => `https://x/${file}`)).toContain(
    "![](https://x/a.webp)",
  );
  expect(nameRest([])).toBe("");
  expect(nameRest(["Agents", "Runs"])).toBe(
    "**Different too, but not shown here:** Agents; Runs.",
  );
  const many = Array.from({ length: 52 }, (_, index) => `Page ${index + 1}`);
  expect(nameRest(many)).toEndWith("; Page 50; and 2 more.");
  expect(nameFiles(2, 84)).toBe(
    "Not listed here: 74 other changed files, with the fewest untested lines.",
  );
});

test("a line of code is tested when its own part ran", () => {
  const text = `import { a } from "a";
// A comment.
export const b = a
  ? "yes"
  : "no";
`;
  const at = (line: number, column: number, endLine: number, end: number) => ({
    start: { line, column },
    end: { line: endLine, column: end },
  });
  const map = {
    statementMap: { "0": at(3, 17, 5, 8) },
    branchMap: { "0": { locations: [at(4, 4, 4, 9), at(5, 4, 5, 8)] } },
  };
  expect(linesOf(text, map, new Set(["0", "0.0"]))).toEqual({
    tested: [4],
    untested: [5],
  });
  expect(rangesOf([3, 4, 5, 9])).toEqual([
    [3, 5],
    [9, 9],
  ]);
});

test("only changed lines of code count for the first number", () => {
  const diff = `--- a/packages/x/a.ts
+++ b/packages/x/a.ts
@@ -1 +1,3 @@
@@ -9,2 +11 @@
@@ -20,2 +20,0 @@
--- /dev/null
+++ b/README.md
@@ -0,0 +1 @@
`;
  const changed = changedLines(diff);
  expect([...(changed.get("packages/x/a.ts") ?? [])]).toEqual([1, 2, 3, 11]);
  const change = compareLines(
    { "packages/x/a.ts": { tested: [1], untested: [9] } },
    { "packages/x/a.ts": { tested: [1, 2, 5], untested: [11, 12] } },
    changed,
  );
  expect(change.changed).toEqual({ tested: 2, total: 3 });
  expect(change.files[0]?.untested).toEqual([11]);
  expect(change.areas).toEqual([
    {
      ...{ name: "packages/x" },
      ...{ before: { tested: 1, total: 2 }, after: { tested: 3, total: 5 } },
    },
  ]);
});

/** Two repos: one that stands for GitHub, and a clone. And a `gh` that's this shell script. */
async function withRepos(
  gh: string,
  work: (place: {
    folder: string;
    origin: string;
    repo: string;
    /** Runs code in that clone, in a process of its own, because the command works where it's called. */
    run: (module: string, code: string) => Promise<unknown>;
  }) => Promise<void>,
) {
  const folder = await mkdtemp(join(tmpdir(), "pull-request-"));
  const [origin, repo, bin] = ["origin", "repo", "bin"].map((name) =>
    join(folder, name),
  ) as [string, string, string];
  await $`git init --quiet --bare --initial-branch main ${origin}`;
  await $`git clone --quiet ${origin} ${repo}`.quiet();
  await $`git -C ${repo} config user.name Test && git -C ${repo} config user.email test@example.com`;
  await mkdir(bin);
  await Bun.write(join(bin, "gh"), `#!/bin/sh\n${gh}\n`);
  await chmod(join(bin, "gh"), 0o755);
  const run = (module: string, code: string) => {
    const path = JSON.stringify(join(REPO, "scripts/pull-request", module));
    const text = `const it = await import(${path}); console.log(JSON.stringify(await (${code}).catch(({ message }) => message)) ?? "null");`;
    return $`bun -e ${text}`
      .cwd(repo)
      .env({
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        HOME: folder,
      })
      .json();
  };
  try {
    await work({ folder, origin, repo, run });
  } finally {
    await rm(folder, { recursive: true });
  }
}

test("each picture goes up once, however often it's asked for", async () => {
  // Answers with the next file, and fails like the real one unless GitHub took it.
  const gh = `case "$*" in *"--jq .id"*) echo 7; exit;; esac
echo "$*" >> "$HOME/calls"
answer="$HOME/answers/$(wc -l < "$HOME/calls" | tr -d ' ')"
cat "$answer"
head -1 "$answer" | grep -q ' 201 ' || { echo "gh: refused" >&2; exit 1; }`;
  await withRepos(gh, async ({ folder, run }) => {
    const path = (name: string) => join(folder, name);
    const answer = (status: string, body: object, header = "X: y") =>
      `HTTP/2.0 ${status}\r\n${header}\r\n\r\n${JSON.stringify(body)}`;
    const urlOf = (name: string) =>
      `https://github.com/user-attachments/assets/${name}`;
    const answers = [
      answer("201 Created", { url: urlOf("one") }),
      answer(
        "429 Too Many Requests",
        { message: "You have exceeded a secondary rate limit" },
        "Retry-After: 0",
      ),
      answer("201 Created", { url: urlOf("two") }),
      answer("422 Unprocessable Entity", { message: "Not a picture" }),
      answer("201 Created", { url: "https://example.com/three" }),
      answer("201 Created", { url: urlOf("three") }),
    ];
    for (const [index, text] of answers.entries()) {
      await Bun.write(path(`answers/${index + 1}`), text);
    }
    for (const name of ["one.webp", "two.png", "three.svg"]) {
      await Bun.write(path(name), name);
    }
    await Bun.write(path("same as one.webp"), "one.webp");
    await Bun.write(path("new.webp"), "new");
    await Bun.write(path("big.png"), new Uint8Array(10_000_001));
    const attach = (...names: string[]) =>
      run(
        "attachments.ts",
        `it.attach(${JSON.stringify(names.map(path))}).then((all) => [...all.values()])`,
      );
    const calls = async () =>
      (await Bun.file(path("calls")).text()).trim().split("\n");

    // It waits when GitHub says so, and stops at anything else.
    expect(await attach("one.webp", "two.png", "three.svg")).toContain(
      "GitHub didn't take three.svg: gh: refused",
    );
    expect(await calls()).toHaveLength(4);
    expect((await calls())[1]).toContain(
      "assets?name=two.png&content_type=image%2Fpng&repository_id=7",
    );
    expect(await attach("three.svg")).toContain("gave it no address");
    // What's up by now isn't sent again.
    const all = ["one.webp", "two.png", "same as one.webp", "three.svg"];
    const addresses = ["one", "two", "one", "three"].map(urlOf);
    expect(await attach(...all)).toEqual(addresses);
    expect(await attach(...all)).toEqual(addresses);
    expect(await calls()).toHaveLength(6);

    // It finds these before it sends anything.
    expect(await attach("new.webp", "big.png")).toContain(
      "more than the 10 MB",
    );
    expect(await attach("new.webp", "notes.txt")).toContain(
      "doesn't show such a file",
    );
    expect(await calls()).toHaveLength(6);
  });
});

test("it never pushes to a branch that others build on, and only the commit it's about", async () => {
  await withRepos("echo []", async ({ origin, repo, run }) => {
    const commit = async (text: string) => {
      await $`git -C ${repo} commit --quiet --allow-empty -m ${text}`;
      return (await $`git -C ${repo} rev-parse HEAD`.text()).trim();
    };
    const push = (commit: string, branch: string, base: string) =>
      run(
        "github.ts",
        `it.pushBranch(${JSON.stringify({ commit, branch, base })})`,
      );
    const refs = () =>
      $`git -C ${origin} for-each-ref --format=${"%(refname:short) %(objectname)"}`.text();
    const first = await commit("First");
    await commit("Made while the pictures were taken");

    expect(await push(first, "main", "next")).toContain("never pushes to main");
    expect(await push(first, "next", "main")).toContain("never pushes to next");
    expect(await push(first, "mine", "mine")).toContain("Switch to a branch");
    expect(await refs()).toBe("");
    expect(await push(first, "mine", "main")).toBeNull();
    expect(await refs()).toBe(`mine ${first}\n`);

    // Somebody else pushed there in the meantime.
    const later = await commit("By somebody else");
    await $`git -C ${repo} push --quiet origin ${later}:refs/heads/mine`.quiet();
    await $`git -C ${repo} reset --quiet --hard ${first}`;
    const mine = await commit("Mine");
    expect(await push(mine, "mine", "main")).toContain(
      "Get them with git pull",
    );
    expect(await refs()).toBe(`mine ${later}\n`);

    // Somebody may have a pull request from next. Its text is fine once the commit is there.
    await $`git -C ${repo} push --quiet origin ${first}:refs/heads/next`.quiet();
    expect(await push(first, "next", "main")).toBeNull();
  });
});

test("CI goes again when only the text stopped it", async () => {
  const text = READS_THE_TEXT;
  const ci = await Bun.file(join(REPO, ".github/workflows/ci.yml")).text();
  expect(ci).toContain(`- name: ${text}\n`);

  const job = (...failed: string[]) => ({
    steps: [
      { name: "Set up job", conclusion: "success" },
      ...failed.map((name) => ({ name, conclusion: "failure" })),
      { name: "Run bun ci", conclusion: null },
    ],
  });
  const stopped = { steps: [{ name: "Run tests", conclusion: "cancelled" }] };
  const jobs: Record<string, object[]> = {
    11: [stopped, job(text)],
    12: [job("Run tests")],
    13: [job(text), job("Run tests")],
    14: [stopped],
  };
  const gh = `echo "$*" >> "$HOME/calls"
case "$*" in
  *rerun*) echo "{}";;
  *head_sha*) cat "$HOME/runs";;
  *) cat "$HOME/$(echo "$*" | sed 's|.*runs/||; s|/|-|')";;
esac`;
  await withRepos(gh, async ({ folder, run }) => {
    for (const [id, all] of Object.entries(jobs)) {
      await Bun.write(
        join(folder, `${id}-jobs`),
        JSON.stringify({ jobs: all }),
      );
    }
    const checkAgain = async (...ids: number[]) => {
      const runs = { workflow_runs: ids.map((id) => ({ id })) };
      await Bun.write(join(folder, "runs"), JSON.stringify(runs));
      await rm(join(folder, "calls"), { force: true });
      const isStarted = await run("github.ts", `it.checkAgain("abc123")`);
      const calls = await Bun.file(join(folder, "calls")).text();
      expect(calls).toContain("head_sha=abc123&event=pull_request");
      return [isStarted, calls.match(/POST .*/g)];
    };
    expect(await checkAgain(11)).toEqual([
      true,
      ["POST repos/{owner}/{repo}/actions/runs/11/rerun-failed-jobs"],
    ]);
    // A test that fails is never tried again without somebody looking at it.
    expect(await checkAgain(12)).toEqual([false, null]);
    expect(await checkAgain(13)).toEqual([false, null]);
    expect(await checkAgain(14)).toEqual([false, null]);
    expect(await checkAgain()).toEqual([false, null]);
  });
});

// Pictures and coverage are only made on Linux, and that has flock.
test.skipIf(process.platform !== "linux")(
  "what it started ends with it, however it ends",
  async () => {
    const folder = await mkdtemp(join(tmpdir(), "stop-"));
    const isThere = (pid: number) => {
      try {
        return process.kill(pid, 0);
      } catch {
        return false;
      }
    };
    const module = JSON.stringify(
      join(REPO, "scripts/pull-request/processes.ts"),
    );
    for (const signal of ["SIGTERM", "SIGKILL"] as const) {
      const file = join(folder, signal);
      // The second one waits for its turn.
      const command = Bun.spawn([
        ...["bun", "-e"],
        `const { runLogged } = await import(${module});
        const argv = ["flock", ${JSON.stringify(`${file}.turn`)}, "sh", "-c", 'echo $$ >> "$0"; sleep 60', ${JSON.stringify(file)}];
        const place = { log: "/dev/null", cwd: "/" };
        await Promise.all([runLogged(argv, place), runLogged(argv, place)]);`,
      ]);
      let pid = 0;
      while (!pid) {
        await Bun.sleep(20);
        pid = Number(
          await Bun.file(file)
            .text()
            .catch(() => ""),
        );
      }
      expect(isThere(pid)).toBe(true);
      command.kill(signal);
      await command.exited;
      while (isThere(pid)) await Bun.sleep(20);
      await Bun.sleep(200);
      // The other one may have got its turn while both ended, but not for long.
      // By itself, it would stay longer than this test may take.
      const all = (await Bun.file(file).text()).trim().split("\n");
      while (all.some((each) => isThere(Number(each)))) await Bun.sleep(20);
    }
    await rm(folder, { recursive: true });
  },
);

test("no failure in a run of tests is overlooked", async () => {
  const folder = await mkdtemp(join(tmpdir(), "failures-"));
  /** Runs these files as Bun does, because only that says how it writes about them. */
  const run = async (files: Record<string, string>) => {
    await rm(folder, { recursive: true, force: true });
    for (const [name, text] of Object.entries(files)) {
      const start =
        'import { beforeAll, describe, expect, test } from "bun:test";';
      await Bun.write(
        join(folder, `tests/${name}.test.ts`),
        `${start}\n${text}`,
      );
    }
    const child = Bun.spawn(["bun", "test", "--isolate"], {
      // As the command does it. Bun writes something else in CI.
      ...{ cwd: folder, env: { PATH: process.env.PATH } },
      ...{ stdout: "ignore", stderr: "pipe" },
    });
    const log = await new Response(child.stderr).text();
    return { log, code: await child.exited };
  };
  const good = 'test("works", () => {});';
  const failed = "test('one (1)', () => expect(1).toBe(2));";
  // After this many, Bun repeats at the end what failed.
  const many =
    'for (let each = 0; each < 50; each++) test(String(each), () => {}); test.skip("later", () => {});';
  const all = await run({
    ...{ good, many },
    named: `${failed} describe("group", () => { ${failed} });`,
    import: `import "./not-there"; ${good}`,
    top: `await Promise.reject(new Error("The site didn't start")); ${good}`,
    before: `beforeAll(() => { throw new Error("No site"); }); ${good}`,
  });
  expect(all.log).toMatch(/^\d+ tests failed:$/m);
  const result = readLog(all.log, all.code);
  expect(result?.failed).toHaveLength(5);
  expect(result?.failed).toEqual(
    expect.arrayContaining([
      { file: "tests/named.test.ts", name: "one (1)" },
      { file: "tests/named.test.ts", name: "group > one (1)" },
      { file: "tests/import.test.ts" },
      { file: "tests/top.test.ts" },
      { file: "tests/before.test.ts" },
    ]),
  );
  const fine = await run({ good });
  expect(readLog(fine.log, fine.code)).toEqual({ tests: 1, failed: [] });
  // What it can't name is a failure too.
  const unknown = [{ file: "something that Bun doesn't name" }];
  expect(readLog(fine.log, 1)?.failed).toEqual(unknown);
  const more = fine.log.replace(" 0 fail", " 1 fail");
  expect(readLog(more, 1)?.failed).toEqual(unknown);
  // It ended before its tests did.
  expect(readLog("tests/good.test.ts:\n", 1)).toBeUndefined();
  await rm(folder, { recursive: true });
});

test("pictures are only kept when nothing may have gone wrong", () => {
  const shot = { name: "Agents", size: "phone" } as const;
  const shown = (missing?: string, problems: string[] = []) => ({
    ...{ shots: [{ ...shot, missing }], printed: {}, problems, unfit: [] },
  });
  const [before, after] = [{ isNew: false }, { isNew: true }];
  expect(isWhole(shown(), after)).toBe(true);
  expect(isWhole(shown("it answers 500"), before)).toBe(false);
  expect(isWhole(shown(undefined, ["Connecting Discord"]), before)).toBe(false);
  // Only the version before may not have a page yet.
  expect(isWhole(shown(NO_PAGE), before)).toBe(true);
  expect(isWhole(shown(NO_PAGE), after)).toBe(false);
});

test("no path of this machine gets into a text", () => {
  expect(withoutPaths("No /home/mike/x/run-1/a.png. See /agents/new")).toBe(
    "No …/a.png. See /agents/new",
  );
});
