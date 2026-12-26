import { afterAll, beforeAll, expect, test } from "bun:test";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { catalog } from "@agent-tools/catalog";
import { catalogSchema } from "@agent-tools/internal";
import { flagsOf } from "../apps/cli/args";
import { ownToolboxes } from "../apps/mcp/toolboxes";

const CLI = join(import.meta.dir, "../apps/cli/index.ts");

/** What the hosted app had at the last command. */
const tools = [
  {
    name: "linear_create_issue",
    description: "Creates an issue.\nWith a second line.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Its title" },
        priority: { type: "string", enum: ["high", "low"] },
        isDraft: { type: "boolean" },
        picture: { type: "string", contentEncoding: "base64" },
      },
      required: ["title"],
    },
    effect: "write",
  },
  {
    name: "linear_list_issues",
    description: "Lists issues.",
    inputSchema: { type: "object", properties: {} },
    effect: "write",
  },
];

let home: string;
let env: Record<string, string>;
beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), "agent-tools-completion-"));
  const write = async (file: string, text: string) => {
    const path = join(home, file);
    await mkdir(join(path, ".."), { recursive: true });
    await writeFile(path, text);
    return path;
  };
  // Nobody answers there: a completion must not need the network.
  await write(
    ".config/agent-tools/login.json",
    JSON.stringify({ app: "http://127.0.0.1:9", token: "none" }),
  );
  await write(".cache/agent-tools/tools.json", JSON.stringify({ tools }));
  await write("files/a picture.png", "");
  await chmod(
    await write(
      "bin/agent-tools",
      `#!/bin/sh\nexec '${process.execPath}' '${CLI}' "$@"\n`,
    ),
    0o755,
  );
  // As bash does it after a tab, with the words so far as arguments.
  await write(
    "tab.bash",
    `source <(agent-tools completion bash)
COMP_WORDS=(agent-tools "$@")
COMP_CWORD=$#
_agent_tools
printf '%s\\n' "\${COMPREPLY[@]}"
`,
  );
  env = { HOME: home, PATH: `${join(home, "bin")}:${process.env.PATH}` };
});
afterAll(() => rm(home, { recursive: true }));

function run(...command: string[]) {
  const child = Bun.spawnSync(command, { cwd: join(home, "files"), env });
  return {
    exitCode: child.exitCode,
    stdout: child.stdout.toString(),
    stderr: child.stderr.toString(),
  };
}

/** What bash offers for the last of these words. */
function tab(...words: string[]) {
  const { stdout, stderr } = run("bash", join(home, "tab.bash"), ...words);
  expect(stderr).toBe("");
  return stdout.split("\n").filter(Boolean);
}

test("bash completes commands, services, tools, flags, fixed values and files", () => {
  expect(tab("ver")).toEqual(["version"]);
  expect(tab("lin")).toEqual(["linear"]);
  expect(tab("linear", "")).toEqual(["create-issue", "list-issues"]);
  expect(tab("linear", "create-issue", "--")).toEqual([
    "--title",
    "--priority",
    "--is-draft",
    "--picture",
    "--help",
  ]);
  expect(tab("linear", "create-issue", "--priority", "")).toEqual([
    "high",
    "low",
  ]);
  expect(tab("linear", "create-issue", "--picture", "a")).toEqual([
    "a picture.png",
  ]);
  expect(tab("completion", "")).toEqual(["bash", "zsh", "fish"]);
  expect(tab("home-connection", "u")).toEqual(["upgrade", "uninstall"]);
  expect(tab("home-connection", "logs", "--")).toEqual(["--follow", "--json"]);
});

test("bash completes tool discovery commands and their flags", () => {
  expect(tab("find-")).toEqual(["find-tools"]);
  expect(tab("call-")).toEqual(["call-tool"]);
  expect(tab("find-tools", "--")).toEqual(["--help"]);
  expect(tab("call-tool", "spotify_api_get_multiple_albums", "--")).toEqual([
    "--input",
    "--file",
    "--out",
    "--stdout",
    "--help",
  ]);
  expect(
    tab("call-tool", "spotify_api_get_multiple_albums", "--out", "a"),
  ).toEqual(["a picture.png"]);
});

test("it offers nothing where anything goes, and no flag twice", () => {
  expect(tab("linear", "create-issue", "--title", "")).toEqual([]);
  expect(tab("linear", "no-such-tool", "")).toEqual([]);
  expect(tab("linear", "create-issue", "--is-draft", "--i")).toEqual([]);
});

test("a description stays on one line", () => {
  expect(run("agent-tools", "complete", "linear", "cre").stdout).toBe(
    "create-issue\tCreates an issue.\n",
  );
});

test("it says which shells it knows", () => {
  expect(run("agent-tools", "completion", "tcsh")).toMatchObject({
    exitCode: 1,
    stderr:
      "invalid_input: Say for which shell: agent-tools completion <bash|zsh|fish>\n",
  });
});

test("every tool's inputs can be flags", () => {
  // As the CLI gets them from the hosted app.
  const all = [...catalog, ...ownToolboxes.flatMap(({ tools }) => tools)];
  const { tools } = catalogSchema.parse({ tools: all });
  expect(tools).toHaveLength(all.length);
  for (const tool of tools) expect(() => flagsOf(tool)).not.toThrow();
});
