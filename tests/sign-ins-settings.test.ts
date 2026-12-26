import { afterAll, beforeEach, expect, test } from "bun:test";
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  addToClaudeSettings,
  appOf,
  claudeLine,
  codexLines,
  lookAtClaudeSettings,
} from "../apps/cli/app-settings";
import { agentFileIn, savedAgents } from "../apps/cli/saved-login";

// The line that `agent add` puts in Claude Code's settings, so that the
// commands it runs name the agent. Only ever in a folder that this test made:
// the real settings of whoever runs it are never read or written.

const made: string[] = [];
let folder: string;
let file: string;

beforeEach(async () => {
  const home = await mkdtemp(join(tmpdir(), "settings-"));
  made.push(home);
  folder = join(home, ".claude");
  file = join(folder, "settings.json");
  await mkdir(folder);
});

afterAll(async () => {
  for (const home of made) await rm(home, { recursive: true, force: true });
});

const add = (name = "claude-code") => addToClaudeSettings(name, file);
const text = () => readFile(file, "utf8");
const modeOf = async (path: string) => (await stat(path)).mode & 0o777;

test("the line is added, and the rest of the file is kept as it was", async () => {
  const before = {
    model: "opus",
    permissions: { allow: ["Bash(ls:*)"], deny: [] },
    env: { DISABLE_AUTO_COMPACT: "1" },
    hooks: { Stop: [{ hooks: [{ type: "command", command: "say done" }] }] },
  };
  await writeFile(file, JSON.stringify(before), { mode: 0o640 });
  await chmod(file, 0o640);
  expect(await add()).toEqual({ result: "added", file });
  const after = JSON.parse(await text());
  expect(after).toEqual({
    ...before,
    env: { DISABLE_AUTO_COMPACT: "1", AGENT_TOOLS_AGENT: "claude-code" },
  });
  // In the order that they had, with the new value last among its own.
  expect(Object.keys(after)).toEqual(Object.keys(before));
  expect(Object.keys(after.env)).toEqual([
    "DISABLE_AUTO_COMPACT",
    "AGENT_TOOLS_AGENT",
  ]);
  expect(await modeOf(file)).toBe(0o640);
  // Nothing else is left in the folder.
  expect(await readdir(folder)).toEqual(["settings.json"]);
  // What it showed before is what's in the file now.
  expect(claudeLine("claude-code")).toBe(
    '"env": { "AGENT_TOOLS_AGENT": "claude-code" }',
  );

  // A second time, it's there, and nothing is written.
  const written = await text();
  expect(await add()).toEqual({ result: "there", file });
  expect(await text()).toBe(written);
});

test("a file that has the line already isn't written, however it's spaced", async () => {
  const before =
    '{"env":{ "AGENT_TOOLS_AGENT" :"claude-code"},\n\n"model":"opus"}';
  await writeFile(file, before);
  expect(await add()).toEqual({ result: "there", file });
  expect(await text()).toBe(before);
});

test("a file that names another agent is left alone, and says which", async () => {
  const before = '{"env": {"AGENT_TOOLS_AGENT": "reviewer"}}';
  await writeFile(file, before);
  expect(await add()).toEqual({ result: "another", file, names: "reviewer" });
  expect(await text()).toBe(before);
});

test("a file that's a link is written where the link leads, and stays a link", async () => {
  const elsewhere = join(folder, "..", "dotfiles");
  await mkdir(elsewhere);
  const target = join(elsewhere, "claude.json");
  await writeFile(target, '{"model": "opus"}');
  await symlink(target, file);
  expect(await add()).toEqual({ result: "added", file });
  expect((await lstat(file)).isSymbolicLink()).toBe(true);
  expect(JSON.parse(await readFile(target, "utf8"))).toEqual({
    model: "opus",
    env: { AGENT_TOOLS_AGENT: "claude-code" },
  });
  expect(await readdir(elsewhere)).toEqual(["claude.json"]);
  expect(await readdir(folder)).toEqual(["settings.json"]);

  // A link that leads nowhere stays one.
  await rm(target);
  expect(await add()).toMatchObject({ result: "left" });
  expect((await lstat(file)).isSymbolicLink()).toBe(true);
  expect(await readdir(elsewhere)).toEqual([]);
});

test("a file that isn't what it should be stays untouched, byte for byte", async () => {
  const cases: [string, string][] = [
    ['{"model": "opus",}', "it isn't valid JSON"],
    ["// my settings\n{}", "it isn't valid JSON"],
    ['{"model": "opus"', "it isn't valid JSON"],
    ["[]", "it isn't a list of settings"],
    ['"env"', "it isn't a list of settings"],
    ["null", "it isn't a list of settings"],
    ['{"env": "AGENT_TOOLS_AGENT=x"}', 'its "env" isn\'t a list of values'],
    ['{"env": ["AGENT_TOOLS_AGENT"]}', 'its "env" isn\'t a list of values'],
    ['{"env": null}', 'its "env" isn\'t a list of values'],
    [`{"note": "${"x".repeat(1024 * 1024)}"}`, "it's too long"],
  ];
  for (const [before, why] of cases) {
    await writeFile(file, before);
    expect([before.slice(0, 40), await add()]).toEqual([
      before.slice(0, 40),
      { result: "left", file, why },
    ]);
    expect((await text()) === before).toBe(true);
    expect(await readdir(folder)).toEqual(["settings.json"]);
  }
  // A folder where the file should be.
  await rm(file);
  await mkdir(file);
  expect(await add()).toEqual({ result: "left", file, why: "it isn't a file" });
});

test("without Claude Code's folder nothing is made, and with it an empty or missing file gets the one line", async () => {
  await rm(folder, { recursive: true });
  expect(await add()).toEqual({
    result: "left",
    file,
    why: "Claude Code has no settings here",
  });
  expect(await stat(folder).catch(() => "none")).toBe("none");

  await mkdir(folder);
  expect(await add()).toEqual({ result: "added", file });
  expect(await text()).toBe(
    '{\n  "env": {\n    "AGENT_TOOLS_AGENT": "claude-code"\n  }\n}\n',
  );
  // Only its owner reads a file that this made.
  expect(await modeOf(file)).toBe(0o600);

  await writeFile(file, "  \n");
  expect(await add()).toEqual({ result: "added", file });
  expect(JSON.parse(await text())).toEqual({
    env: { AGENT_TOOLS_AGENT: "claude-code" },
  });
});

test("a file that can't be written is left alone, and says why", async () => {
  await writeFile(file, '{"model": "opus"}');
  await chmod(folder, 0o500);
  try {
    // Root writes anywhere, so there it's added after all.
    const added = await add();
    if (process.getuid?.() === 0) return;
    expect(added).toEqual({
      result: "left",
      file,
      why: "it can't be changed (EACCES)",
    });
    expect(await text()).toBe('{"model": "opus"}');
  } finally {
    await chmod(folder, 0o700);
  }
});

test("which app's settings a name stands for goes by the name alone", () => {
  expect(appOf("claude-code")).toBe("Claude Code");
  expect(appOf("codex")).toBe("Codex");
  for (const name of ["claude", "claude-code-2", "Codex", "aider", ""]) {
    expect(appOf(name)).toBeUndefined();
  }
  // As Codex's documentation has it: https://developers.openai.com/codex/config-advanced
  expect(codexLines("codex")).toEqual([
    "[shell_environment_policy]",
    'set = { AGENT_TOOLS_AGENT = "codex" }',
  ]);
});

test("the agents with a sign-in in a home are found by their files' names, and nothing is opened", async () => {
  const [home = ""] = made.slice(-1);
  // Without the folder there are none.
  expect(savedAgents(home)).toEqual([]);
  const agents = join(home, ".config/agent-tools/agents");
  await mkdir(agents, { recursive: true });
  expect(savedAgents(home)).toEqual([]);
  expect(agentFileIn(home, "codex")).toBe(join(agents, "codex.json"));
  for (const name of [
    "codex.json",
    "claude-code.json",
    // A draft that waits for the owner's Allow, and what can't be an agent's name.
    "t3-code.json.0b7f1c1e-5d1c-4c57-9d0e-0d6d1a1a2b3c",
    "Not A Name.json",
    ".json",
    "notes.txt",
  ]) {
    // Nothing in them, and nobody may read them: the names are enough.
    await writeFile(join(agents, name), "", { mode: 0o000 });
  }
  expect(savedAgents(home)).toEqual(["claude-code", "codex"]);
});

test("looking first says what adding would do, and writes nothing", async () => {
  const look = (name = "claude-code") => lookAtClaudeSettings(name, file);
  // No file yet: it would be added, and still isn't there.
  expect(await look()).toEqual({ result: "added", file });
  expect(await readdir(folder)).toEqual([]);
  const cases: [string, Awaited<ReturnType<typeof look>>][] = [
    ['{"model": "opus"}', { result: "added", file }],
    [
      '{"env": {"AGENT_TOOLS_AGENT": "claude-code"}}',
      { result: "there", file },
    ],
    [
      '{"env": {"AGENT_TOOLS_AGENT": "codex"}}',
      { result: "another", file, names: "codex" },
    ],
    ["{not json", { result: "left", file, why: "it isn't valid JSON" }],
  ];
  for (const [before, would] of cases) {
    await writeFile(file, before);
    expect([before, await look()]).toEqual([before, would]);
    expect(await text()).toBe(before);
    expect(await readdir(folder)).toEqual(["settings.json"]);
  }
  // And what it says is what adding then does.
  await writeFile(file, '{"model": "opus"}');
  expect((await look()).result).toBe((await add()).result);
  expect((await look()).result).toBe("there");
});
