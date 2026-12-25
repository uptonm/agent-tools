import { afterAll, beforeAll, expect, test } from "bun:test";
import { chmod, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// The guard for a machine where agents work: git refuses a push to the main
// branch there. Everything here is in a folder of its own, with its own home.

const INSTALL = resolve("scripts/push-guard/install.sh");

let home: string;
let work: string;

async function run(argv: string[], cwd = home) {
  const { PATH = "" } = process.env;
  const env = {
    ...{ HOME: home, PATH, GIT_CONFIG_NOSYSTEM: "1" },
    ...{ GIT_AUTHOR_NAME: "A", GIT_AUTHOR_EMAIL: "a@example.com" },
    ...{ GIT_COMMITTER_NAME: "A", GIT_COMMITTER_EMAIL: "a@example.com" },
  };
  const child = Bun.spawn(argv, { cwd, env, stdout: "pipe", stderr: "pipe" });
  const [out, error] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { code: await child.exited, said: (out + error).trim() };
}

async function git(...argv: string[]) {
  const { code, said } = await run(["git", ...argv], work);
  if (code !== 0) throw new Error(said);
  return said;
}

const push = (...argv: string[]) => run(["git", "push", ...argv], work);
const commit = (text: string) =>
  git("commit", "--quiet", "--allow-empty", "-m", text);

/** Which commit a branch is on at the other end. */
const there = async (branch: string, other = "other.git") =>
  (await run(["git", "-C", other, "rev-parse", branch])).said;

/** Gives the repo a hook of its own, which writes down what it was told. */
async function ownHook(name: string, last = "exit 0") {
  const hook = join(work, ".git/hooks", name);
  const told = join(home, `${name}.told`);
  await rm(told, { force: true });
  await Bun.write(hook, `#!/bin/sh\n{ echo "$@"; cat; } > ${told}\n${last}\n`);
  await chmod(hook, 0o755);
  return () => Bun.file(told).text();
}

beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), "push-guard-"));
  work = join(home, "work");
  await mkdir(work);
  await run(["git", "init", "--quiet", "--bare", "-b", "main", "other.git"]);
  await run(["git", "init", "--quiet", "--bare", "-b", "trunk", "trunk.git"]);
  await git("init", "--quiet", "-b", "main");
  await git("remote", "add", "origin", "../other.git");
  expect((await run([INSTALL])).code).toBe(0);
  await commit("One");
});

afterAll(() => rm(home, { recursive: true, force: true }));

test("a new repo gets its first main branch, and none after that", async () => {
  expect((await push("origin", "main")).code).toBe(0);
  const before = await there("main");
  await commit("Two");
  for (const argv of [
    ["origin", "main"],
    ["--force", "origin", "HEAD:main"],
    ["origin", ":main"],
    ["../other.git", "HEAD:refs/heads/main"],
    ["origin", "HEAD:refs/heads/tasks/eng-1", "HEAD:main"],
  ]) {
    const { code, said } = await push(...argv);
    expect(code).not.toBe(0);
    expect(said).toContain("This machine doesn't push to main.");
  }
  expect(await there("main")).toBe(before);
  // Nothing of a push gets there when one part of it is refused.
  expect(await there("refs/heads/tasks/eng-1")).not.toMatch(/^[0-9a-f]{40}$/);
});

test("other branches and tags get there, also ones with main in their name", async () => {
  await git("tag", "v1");
  const { code } = await push(
    ...["origin", "HEAD:tasks/eng-2", "HEAD:main-menu", "HEAD:fix/main", "v1"],
  );
  expect(code).toBe(0);
  const now = await git("rev-parse", "HEAD");
  for (const branch of ["tasks/eng-2", "main-menu", "fix/main", "v1"]) {
    expect(await there(branch)).toBe(now);
  }
});

test("a main branch with another name counts too", async () => {
  await git("remote", "add", "second", "../trunk.git");
  expect((await push("second", "HEAD:trunk")).code).toBe(0);
  await git("fetch", "--quiet", "second");
  await git("remote", "set-head", "second", "--auto");
  await commit("Three");
  const { code, said } = await push("second", "HEAD:trunk");
  expect(code).not.toBe(0);
  expect(said).toContain("This machine doesn't push to trunk.");
  expect((await push("second", "HEAD:tasks/eng-3")).code).toBe(0);
});

test("it holds in a second folder of the same repo", async () => {
  await git("worktree", "add", "--quiet", "../second", "-b", "tasks/eng-4");
  const second = join(home, "second");
  const refused = await run(["git", "push", "origin", "HEAD:main"], second);
  expect(refused.said).toContain("This machine doesn't push to main.");
  const told = await ownHook("pre-push");
  const { code } = await run(["git", "push", "origin", "HEAD"], second);
  expect(code).toBe(0);
  expect(await told()).toContain("refs/heads/tasks/eng-4");
});

test("a repo's own hooks go on working, with all that git tells them", async () => {
  const told = await ownHook("pre-push");
  await commit("Four");
  expect((await push("origin", "HEAD:tasks/eng-5")).code).toBe(0);
  const now = await git("rev-parse", "HEAD");
  expect(await told()).toBe(
    `origin ../other.git\nHEAD ${now} refs/heads/tasks/eng-5 ${"0".repeat(40)}\n`,
  );

  await ownHook("pre-push", "exit 1");
  expect((await push("origin", "HEAD:tasks/eng-6")).code).not.toBe(0);
  await rm(join(work, ".git/hooks/pre-push"));

  const message = await ownHook("commit-msg", "exit 1");
  await expect(commit("Five")).rejects.toThrow();
  expect(await message()).toContain("COMMIT_EDITMSG");
  await rm(join(work, ".git/hooks/commit-msg"));
  await commit("Five");
});

const hooks = () => join(home, ".local/share/push-guard");

test("it leaves another tool's hooks alone, and can be taken back", async () => {
  await git("config", "--global", "core.hooksPath", "/somewhere/else");
  for (const argv of [[INSTALL], [INSTALL, "--remove"]]) {
    const { code, said } = await run(argv);
    expect(code).toBe(1);
    expect(said).toContain("/somewhere/else");
  }
  await git("config", "--global", "core.hooksPath", hooks());
  expect((await run([INSTALL])).code).toBe(0);
  expect((await run([INSTALL, "--remove"])).code).toBe(0);
  expect(await run(["git", "config", "--global", "core.hooksPath"])).toEqual({
    ...{ code: 1, said: "" },
  });
  expect((await push("origin", "HEAD:main")).code).toBe(0);
});
