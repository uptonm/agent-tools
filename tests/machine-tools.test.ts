import { afterAll, beforeAll, expect, test } from "bun:test";
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { catalog } from "@agent-tools/catalog";
import { machineTools } from "@agent-tools/catalog/machine";
import { ToolError } from "@agent-tools/internal";
import { runProgram } from "@agent-tools/internal/program";

const CLI = join(import.meta.dir, "../apps/cli/index.ts");
const speaker = process.platform === "darwin" ? "say" : "espeak-ng";

/** What gt 1.8.6 printed in real repositories. */
const STATE = JSON.stringify({
  main: { trunk: true },
  "feat/a": { trunk: false, needs_restack: false, parents: [{ ref: "main" }] },
  b: { trunk: false, needs_restack: true, parents: [{ ref: "feat/a" }] },
  c: { trunk: false, needs_restack: false, parents: [{ ref: "feat/a" }] },
});
const INFO = `feat/a
10 minutes ago

PR #71 (Draft) feat(github): add a (small) module
https://app.graphite.com/github/pr/acme/app/71
Last submitted version: v1

Parent: main
Children:

\u001b[33mcommit a6ad9ab42e8fb27dfe3768614e8e03d6cb487128\u001b[m
Author: Test <test@example.com>
`;
const CONFLICT = "Hit conflict restacking b on feat/a.\n(3) run gt continue";
const UNTRACKED =
  "ERROR: Cannot perform this operation on untracked branch loose.";

let folder: string;
let repo: string;

/** Programs that note how they were called, and answer like the real ones. */
const FAKES: Record<string, string> = {
  gt: `
    if (args[0] === "state") console.log(${JSON.stringify(STATE)});
    else if (args.includes("--branch=loose")) fail(${JSON.stringify(UNTRACKED)});
    else if (args[0] === "info") console.log(${JSON.stringify(INFO)});
    else if (args[0] === "restack") { console.log(${JSON.stringify(CONFLICT)}); process.exit(1); }
    else console.log("done");`,
  [speaker]: `
    if (args.includes("nope")) fail("Error: no such voice.");
    const out = args[args.indexOf("${speaker === "say" ? "-o" : "-w"}") + 1];
    await Bun.write(out, "spoken: " + (await Bun.stdin.text()));`,
  lame: `
    const [from, to] = args.slice(-2);
    await Bun.write(to, "mp3 of " + (await Bun.file(from).text()));`,
};

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "agent-tools-machine-"));
  repo = join(folder, "repo");
  await mkdir(join(folder, "bin"));
  await mkdir(join(folder, "tmp"));
  await symlink(Bun.which("git") ?? "", join(folder, "bin/git"));
  for (const [name, body] of Object.entries(FAKES)) {
    const path = join(folder, "bin", name);
    await writeFile(
      path,
      `#!${process.execPath}
      const args = process.argv.slice(2);
      const fail = (why) => { console.error(why); process.exit(1); };
      require("node:fs").appendFileSync(${JSON.stringify(join(folder, "calls"))}, JSON.stringify(["${name}", ...args]) + "\\n");
      ${body}`,
    );
    await chmod(path, 0o755);
  }
  await Bun.$`git init -q -b b ${repo}`;
  await writeFile(join(repo, ".git/.graphite_repo_config"), "{}");
});

afterAll(() => rm(folder, { recursive: true }));

/** Runs the real CLI, signed out, with only the fakes and git installed. */
async function run(argv: string[], options: { cwd?: string; path?: string }) {
  await writeFile(join(folder, "calls"), "");
  const child = Bun.spawn([process.execPath, CLI, ...argv], {
    cwd: options.cwd ?? repo,
    env: {
      PATH: options.path ?? join(folder, "bin"),
      HOME: folder,
      TMPDIR: join(folder, "tmp"),
    },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  const calls = (await readFile(join(folder, "calls"), "utf8"))
    .split("\n")
    .filter(Boolean)
    .map((line): string[] => JSON.parse(line));
  return { stdout, stderr, exitCode: await child.exited, calls };
}
const graphite = (command: string, options = {}) =>
  run(["graphite", ...command.split(" ")], options);

test("only the CLI has them", async () => {
  const hosted = new Set(catalog.map(({ name }) => name));
  expect(machineTools.filter(({ name }) => hosted.has(name))).toEqual([]);
  const { stdout } = await run(["--help"], {});
  expect(stdout).toContain("graphite list-branches");
  expect(stdout).toContain("tts synthesize-speech --text <string>");
});

test("graphite reads branches, a branch and what's wrong with one", async () => {
  const list = JSON.parse((await graphite("list-branches")).stdout);
  expect(list.current).toBe("b");
  expect(list.branches).toContainEqual({
    name: "b",
    parent: "feat/a",
    isTrunk: false,
    needsRestack: true,
  });

  const one = await graphite("get-branch --branch feat/a");
  expect(JSON.parse(one.stdout)).toMatchObject({
    name: "feat/a",
    parent: "main",
    children: ["b", "c"],
    pullRequest: {
      number: 71,
      state: "Draft",
      title: "feat(github): add a (small) module",
      url: "https://app.graphite.com/github/pr/acme/app/71",
    },
    commit: "a6ad9ab42e8fb27dfe3768614e8e03d6cb487128",
  });
  expect(one.stdout).not.toContain("\\u001b");

  const check = async (flags = "") =>
    JSON.parse((await graphite(`check-branch${flags}`)).stdout);
  expect(await check(" --branch feat/a")).toMatchObject({ ready: true });
  expect((await check(" --branch loose")).problems).toEqual([
    "Graphite doesn't track loose.",
  ]);
  await writeFile(join(repo, "new"), "");
  expect(await check()).toEqual({
    name: "b",
    ready: false,
    problems: ["b needs a restack.", "Files with uncommitted changes: 1."],
  });
  await rm(join(repo, "new"));
});

test("graphite changes nothing without --confirm, and never forces", async () => {
  const changes = {
    "create-branch --name=x --message=--all": [
      "create",
      "x",
      "--message=--all",
    ],
    "track-branch --branch=x --parent=b": ["track", "x", "--parent=b"],
    "sync-stack": ["sync"],
    "submit-stack --draft": ["submit", "--stack", "--no-edit", "--draft"],
    "merge-stack": ["merge"],
  };
  for (const [command, args] of Object.entries(changes)) {
    const refused = await graphite(command);
    expect(refused.stderr).toStartWith("confirmation_required: ");
    expect(refused.calls).toEqual([]);
    const { stdout, calls } = await graphite(`${command} --confirm`);
    expect(JSON.parse(stdout)).toEqual({ output: "done" });
    expect(calls).toEqual([["gt", ...args, "--no-interactive"]]);
  }
  const preview = await graphite("preview-submit");
  expect(preview.calls[0]).toContain("--dry-run");
});

test("graphite passes on what gt says when it stops", async () => {
  const conflict = await graphite("restack-stack --branch=b --confirm");
  expect(conflict.stderr).toBe(`upstream: gt: ${CONFLICT}\n`);
  expect(conflict.exitCode).toBe(1);
  const untracked = await graphite("get-branch --branch=loose");
  expect(untracked.stderr).toBe(`not_found: gt: ${UNTRACKED}\n`);
});

test("a branch's name can't be a flag, and a new one stays as given", async () => {
  for (const command of [
    "get-branch --branch=-f",
    "track-branch --branch=-f --parent=b --confirm",
    "restack-stack --branch=--force --confirm",
    "create-branch --name=-a --message=x --confirm",
    "create-branch --name=odd#name --message=x --confirm",
  ]) {
    const { stderr, calls } = await graphite(command);
    expect(stderr).toStartWith("invalid_input: ");
    expect(calls).toEqual([]);
  }
});

test("graphite doesn't set itself up in a repository", async () => {
  const cwd = join(folder, "other");
  await Bun.$`git init -q ${cwd}`;
  const { stderr, calls } = await graphite("list-branches", { cwd });
  expect(stderr).toContain("Run `gt init` first.");
  expect(calls).toEqual([]);
});

test("tts saves what was said, and leaves nothing else behind", async () => {
  const text = "-v it's $HOME";
  const { stdout } = await run(
    ["tts", "synthesize-speech", `--text=${text}`, "--rate=200", "--out=a.mp3"],
    { cwd: folder },
  );
  expect(JSON.parse(stdout)).toMatchObject({ program: speaker, rate: 200 });
  const saved = await readFile(join(folder, "a.mp3"), "utf8");
  expect(saved).toBe(`mp3 of spoken: ${text}`);

  const failed = await run(
    ["tts", "synthesize-speech", "--text=hi", "--voice=nope"],
    { cwd: folder },
  );
  expect(failed.stderr).toBe(`upstream: ${speaker}: Error: no such voice.\n`);
  expect(await readdir(join(folder, "tmp"))).toEqual([]);
});

test("a missing program says how to get it", async () => {
  const { stderr } = await run(["tts", "synthesize-speech", "--text=hi"], {
    path: join(folder, "tmp"),
  });
  expect(stderr).toStartWith(`not_found: ${speaker} isn't installed.`);
});

test("a program that takes too long is stopped", async () => {
  const sleep = runProgram("sleep", ["9"], {
    install: "",
    timeoutSeconds: 0.1,
  });
  await expect(sleep).rejects.toThrow(
    new ToolError("upstream", "sleep was stopped. It gets 0.1 seconds."),
  );
});
