import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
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
import {
  agentMachineTools,
  machineTools,
  standaloneTools,
} from "@agent-tools/catalog/machine";
import { type Setting, ToolError } from "@agent-tools/internal";
import { runProgram } from "@agent-tools/internal/program";
import { branchIndependentWrites } from "../packages/graphite/tools/branch-approvals";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import espeakReference from "./fixtures/espeak-ng-1.52-reference.json";
import graphiteReference from "./fixtures/graphite-command-reference.json";
import { connectAs } from "./mcp-caller";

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
const sayFormats = `
  if (args[0] === "-a" && args[1] === "?") {
    console.log("47 Built-in Output\\n54 USB Speakers\\n58 USB Speakers");
    process.exit(0);
  }
  if (args.some((arg) => arg.startsWith("--audio-device="))) process.exit(0);
  if (args.includes("--file-format=?") || args.includes("--data-format=?")) {
    console.log("Fixture Formats");
    process.exit(0);
  }
  if (args.includes("--bit-rate=?")) {
    console.log("128000 192000");
    process.exit(0);
  }
  const output = args.find((arg) => arg.startsWith("--output-file="));
  if (output) {
    await Bun.write(output.slice("--output-file=".length), "spoken: " + (await Bun.stdin.text()));
    process.exit(0);
  }
`;
const FAKES: Record<string, string> = {
  gt: `
    async function pauseLookup(kind) {
      const path = import.meta.dir + "/../pause-" + kind;
      const pause = Bun.file(path);
      if (!(await pause.exists())) return;
      const remaining = Number(await pause.text());
      if (remaining > 1) {
        await Bun.write(path, String(remaining - 1));
        return;
      }
      await Bun.write(import.meta.dir + "/../" + kind + "-entered", "");
      // The parent removes the file after editing the fixture. Check the path
      // anew each time because reading a BunFile can cache its metadata.
      const isPaused = () => Bun.file(path).exists();
      for (let i = 0; i < 1000 && await isPaused(); i++) await Bun.sleep(10);
      if (await isPaused()) fail("The paused " + kind + " fixture timed out.");
    }
    if (args[0] === "state") {
      const state = Bun.file(import.meta.dir + "/../graphite-state");
      const snapshot = (await state.exists()) ? await state.text() : ${JSON.stringify(STATE)};
      await pauseLookup("state");
      console.log(snapshot);
    }
    else if (args[0] === "repo") {
      const config = await Bun.file(".git/.graphite_repo_config").json();
      const remote = config.remote ?? "origin";
      if (args[1] === "remote") console.log(remote);
      else {
        const child = Bun.spawn(["git", "remote", "get-url", "--", remote], { stdout: "pipe" });
        const url = new URL((await new Response(child.stdout).text()).trim());
        const [owner, name] = url.pathname.slice(1).replace(/\\.git$/, "").split("/");
        console.log(args[1] === "owner" ? (config.owner ?? owner) : (config.name ?? name));
      }
    }
    else if (args.includes("--branch=loose")) fail(${JSON.stringify(UNTRACKED)});
    else if (args[0] === "info" && (args.includes("--body") || args.includes("--diff"))) {
      console.log(await Bun.file("graphite-output").text());
    }
    else if (args[0] === "info") {
      await pauseLookup("info");
      console.log(await Bun.file(import.meta.dir + "/../no-pr-info").exists() ? "No PR yet" : ${JSON.stringify(INFO)});
    }
    else if (args[0] === "restack") { console.log(${JSON.stringify(CONFLICT)}); process.exit(1); }
    else console.log("done");`,
  say: sayFormats,
  [speaker]: `
    ${speaker === "say" ? sayFormats : ""}
    const recent = await Bun.file("espeak-1.52").exists();
    const mbrola = await Bun.file("espeak-mbrola").exists();
    if (args.includes("--help")) {
      console.log(recent ? "-P <integer>\\n-D Enable deterministic random mode\\n--ssml-break=<percentage>" : "-p <integer>\\n-m Interpret SSML");
      if (mbrola) console.log("--compile-mbrola=<voice name>");
      process.exit(0);
    }
    if (args.some((arg) => arg.startsWith("--compile-mbrola="))) {
      if (!mbrola) console.error("unrecognized option '--compile-mbrola'");
      else console.log("Compiled MBROLA fixture");
      process.exit(0);
    }
    if (!recent && args.some((arg) => /^(?:-P|-D|--ssml-break)/.test(arg))) fail("Unrecognized eSpeak NG 1.51 option.");
    if (args.includes("--compile-phonemes=voice sources")) {
      console.log("Compiled fixture");
      process.exit(0);
    }
    if (args.includes("--voices") || args.includes("?")) {
      console.log("Fixture Voice");
      process.exit(0);
    }
    const bytes = Buffer.from(await Bun.stdin.arrayBuffer());
    const spoken = (args.includes("--stdin") ? bytes.subarray(0, -1) : bytes).toString("utf8");
    if (args.includes("--pho") && args.includes("-q") && spoken === "Hello there") {
      console.log("_ 100");
      process.exit(0);
    }
    if (args.includes("--ipa") && args.includes("-q")) {
      console.log(spoken === "Church" ? "t͡ʃ" : spoken);
      process.exit(0);
    }
    if (args.includes("--split=1")) {
      const path = args.find((arg) => arg.startsWith("-w")).slice(2, -4);
      await Bun.write(path + "_01.wav", "first WAV");
      await Bun.write(path + "_02.wav", "second WAV");
      process.exit(0);
    }
    if (args.includes("nope")) fail("Error: no such voice.");
    const out = args.find((arg) => arg.startsWith("-w") && arg.length > 2)?.slice(2)
      ?? args[args.indexOf("${speaker === "say" ? "-o" : "-w"}") + 1];
    if (args.includes("--stdin") && !args.some((arg) => arg.startsWith("-w"))) {
      await Bun.write(import.meta.dir + "/../playback", spoken);
      process.exit(0);
    }
    await Bun.write(out, "spoken: " + spoken);`,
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
  await Bun.$`git -C ${repo} remote add origin https://github.com/acme/fixture.git`;
  await Bun.$`git -C ${repo} -c user.name=Test -c user.email=test@example.com commit --quiet --allow-empty -m initial`;
  for (const name of ["main", "feat/a", "c", "other"]) {
    await Bun.$`git -C ${repo} branch ${name}`;
  }
  await writeFile(
    join(folder, "mac.ts"),
    `Object.defineProperty(process, "platform", { value: "darwin" });`,
  );
  // Keep using the CLI's real approval loop and the real HTTP route. The
  // fixture acts as the owner within milliseconds, so shorten the poll delay.
  await writeFile(
    join(folder, "approval-poll.ts"),
    `const sleep = Bun.sleep;
    Bun.sleep = (ms) => sleep(ms === 2_000 || ms === 5_000 ? 25 : ms);`,
  );
  await writeFile(join(repo, ".git/.graphite_repo_config"), "{}");
});

afterAll(() => rm(folder, { recursive: true }));

/** Runs the real CLI with only the fakes and git installed. */
async function run(
  argv: string[],
  options: { cwd?: string; path?: string; home?: string; mac?: true },
) {
  await writeFile(join(folder, "calls"), "");
  const preloads = [
    ...(options.mac ? ["--preload", join(folder, "mac.ts")] : []),
    ...(options.home ? ["--preload", join(folder, "approval-poll.ts")] : []),
  ];
  const child = Bun.spawn([process.execPath, ...preloads, CLI, ...argv], {
    cwd: options.cwd ?? repo,
    env: {
      PATH: options.path ?? join(folder, "bin"),
      HOME: options.home ?? folder,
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

test("each Graphite write has a local change preview or an independent action", () => {
  const independent = [];
  for (const tool of machineTools) {
    if (!tool.name.startsWith("graphite_") || tool.effect === "read") continue;
    const reason = branchIndependentWrites[tool.name];
    if (tool.localChangePreview) expect(reason).toBeUndefined();
    else {
      expect(reason, tool.name).toBeTruthy();
      independent.push(tool.name);
    }
  }
  expect(independent.sort()).toEqual(
    Object.keys(branchIndependentWrites).sort(),
  );
});

test("the command-reference inventory covers the machine catalog", async () => {
  const source = await Bun.file(
    join(import.meta.dir, "../docs/machine-tool-coverage.md"),
  ).text();
  const names = new Set(
    [...source.matchAll(/`((?:graphite|tts)_[a-z_]+)`/g)].map(
      ([, name]) => name,
    ),
  );
  expect([...names].sort()).toEqual(
    machineTools.map(({ name }) => name).sort(),
  );
  const commands = new Set<string>();
  const graphiteOptions = new Map<string, string>();
  const espeakOptions = new Map<string, string>();
  let espeak = false;
  for (const row of source.split("\n")) {
    if (row === "## eSpeak NG") espeak = true;
    if (!row.startsWith("|")) continue;
    const [, cell = "", tool = "", native = ""] = row
      .split("|")
      .map((part) => part.trim());
    if (!cell.includes("`")) continue;
    expect(tool !== "—", cell).not.toBe(native !== "—");
    const coverage = tool === "—" ? "native" : "implemented";
    if (espeak) {
      for (const [, flags = ""] of cell.matchAll(/`([^`]+)`/g)) {
        for (const [flag] of flags.matchAll(/--[\w-]+|-[a-z]/gi))
          espeakOptions.set(flag, coverage);
      }
      continue;
    }
    let command = cell.startsWith("Global ") ? "global" : undefined;
    for (const [, token = ""] of cell.matchAll(/`([^`]+)`/g)) {
      const first = token.split(" ")[0] ?? "";
      if (Object.hasOwn(graphiteReference.commands, first)) command = first;
      if (!command) continue;
      commands.add(command);
      for (const [flag] of token.matchAll(/--[\w-]+/g))
        graphiteOptions.set(`${command} ${flag}`, coverage);
    }
  }
  expect([...commands].sort()).toEqual(
    Object.keys(graphiteReference.commands).sort(),
  );
  const expectedGraphite = Object.entries(graphiteReference.commands).flatMap(
    ([command, options]) =>
      Object.entries(options).map(([flag, coverage]): [string, string] => [
        `${command} ${flag}`,
        coverage,
      ]),
  );
  expect([...graphiteOptions].sort()).toEqual(expectedGraphite.sort());
  expect([...espeakOptions].sort()).toEqual(
    Object.entries(espeakReference.options).sort(),
  );
  for (const tool of agentMachineTools)
    expect(tool.startsOff, tool.name).toBe(true);
  for (const tool of standaloneTools)
    expect(tool.startsOff, tool.name).toBeUndefined();
});

test("only the CLI has them", async () => {
  const hosted = new Set(catalog.map(({ name }) => name));
  expect(machineTools.filter(({ name }) => hosted.has(name))).toEqual([]);
  const { stdout } = await run(["--help"], {});
  expect(stdout).toContain("graphite (");
  expect(stdout).toContain("tts (");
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
  const configFile = join(repo, ".git/.graphite_repo_config");
  const oldConfig = await readFile(configFile, "utf8");
  try {
    await writeFile(
      configFile,
      JSON.stringify({ trunks: [{ name: "main", targetTrunk: null }] }),
    );
    const refused = await graphite("submit-stack --draft");
    expect(refused.stderr).toStartWith("confirmation_required: ");
    expect(refused.calls).toEqual([]);
    for (const [flags, args] of [
      ["", []],
      [" --draft", ["--draft"]],
    ] as const) {
      const submitted = await graphite(`submit-stack${flags} --confirm`);
      expect(submitted.exitCode).toBe(0);
      expect(submitted.calls).toEqual([
        ["gt", "submit", "--stack", "--no-edit", ...args, "--no-interactive"],
      ]);
    }
  } finally {
    await writeFile(configFile, oldConfig);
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

test("new machine tools require an agent grant, including for CLI search, and Ask authorizes one waiting call", async () => {
  const { database, stop } = await startInProcess();
  const home = join(folder, "signed-in");
  const agents = join(home, ".config/agent-tools/agents");
  await mkdir(agents, { recursive: true });
  const { GET } = await import("../apps/mcp/app/api/tools/route");
  const { POST } = await import("../apps/mcp/app/api/tools/[name]/route");
  const { signedInAt } = await import("../apps/mcp/auth/caller");
  const { approve, deny, describeRequest } = await import(
    "../apps/mcp/approvals/decide"
  );
  const { listWaiting } = await import("../apps/mcp/approvals/look");
  const { hashOf } = await import("../apps/mcp/db/hash");
  const { askForAgent, allowAgentRequest, findMachineRequest } = await import(
    "../apps/mcp/db/machine-requests"
  );
  const { countAsUnnamed } = await import("../apps/mcp/db/agents");
  const { countWeek, listCalls, listLastCalls } = await import(
    "../apps/mcp/db/activity"
  );
  const { firstPresets } = await import("../apps/mcp/access/presets");
  const { change, NOTHING } = await import("../apps/mcp/access/permissions");
  const { mayCall } = await import("../apps/mcp/access/may-call");
  const { machineToolboxes } = await import("../apps/mcp/toolboxes");
  const voices = "tts_list_voices";
  const checkout = "graphite_checkout_branch";
  const feedback = "graphite_send_feedback";
  const body = "graphite_show_pr_body";
  const diff = "graphite_show_changes";
  const mbrola = "tts_get_mbrola_phonemes";
  const log = "graphite_show_log";
  const publish = "graphite_publish_stack";
  const queue = "graphite_queue_stack";
  const downstack = "graphite_submit_downstack";
  const restack = "graphite_restack_branches";
  const phonemes = "tts_transcribe_phonemes";
  const espeak = "tts_render_with_espeak";
  const newCommands = [
    "graphite_create_branch_on",
    "graphite_sync_all_trunks",
    "graphite_sync_without_restack",
    "graphite_sync_and_clean_up",
    "graphite_get_stack",
    "graphite_get_stack_and_clean_up",
    "graphite_submit_to_trunk",
    "graphite_resubmit_stack",
    "graphite_reset_commit_author",
    "graphite_split_branch_by_paths",
    "graphite_stage_file",
    "graphite_restore_file",
    "graphite_delete_branch",
    "tts_compile_mbrola",
    "tts_compile_phonemes_from_directory",
    "tts_render_with_local_voice",
    "tts_play_speech",
    "graphite_insert_branch",
    "graphite_pop_branch",
    "graphite_fold_branch_and_close_pr",
    "graphite_go_up",
    "graphite_go_down",
    "graphite_go_to_top",
    "graphite_go_to_bottom",
  ];
  const prCommands = [
    ["comment-on-pr", ["--message=--draft"], ["--comment=--draft"]],
    [
      "request-reviewers",
      ["--reviewers=octo,hub-ot"],
      ["--reviewers=octo,hub-ot"],
    ],
    [
      "request-team-reviewers",
      ["--teams=org/team,other"],
      ["--reviewers=org/team", "--team-reviewers=other"],
    ],
    ["rerequest-review", [], ["--rerequest-review"]],
  ] as const;
  const ownerToken = "atm_local_tools_fixture";
  const machine = await database.query<{ id: string }>(
    "insert into machines (user_id, name, system, token_hash) values ($1, 'laptop', 'linux', $2) returning id",
    [OWNER, hashOf(ownerToken)],
  );
  const machineId = machine.rows[0]?.id;
  if (!machineId) throw new Error("Missing machine fixture.");
  const site = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === "/api/tools") return GET(request);
      return POST(request, {
        params: Promise.resolve({ name: path.split("/").at(-1) ?? "" }),
      });
    },
  });

  const signedIn = (args: string[]) => run(args, { home });
  const as = (setting: Setting, ...args: string[]) =>
    signedIn(["--as", `with-${setting}`, ...args]);
  const search = (...args: string[]) => ["call-tool", ...args, "--input", "{}"];
  const waitFor = async (name: string) => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const waiting = (await listWaiting(OWNER)).find(
        ({ tool }) => tool === name,
      );
      if (waiting) return waiting;
      await Bun.sleep(25);
    }
    throw new Error(`No waiting request for ${name}.`);
  };
  const duringRecheck = async (
    id: string,
    seen: string,
    change: () => Promise<unknown>,
    lookup: "info" | "state" = "info",
  ) => {
    const pause = join(folder, `pause-${lookup}`);
    const entered = join(folder, `${lookup}-entered`);
    await rm(entered, { force: true });
    // Wait on the fourth state read overall, the second after approval.
    await writeFile(pause, lookup === "state" ? "2" : "1");
    try {
      expect((await approve(OWNER, id, seen)).status).toBe("done");
      for (let i = 0; i < 300 && !(await Bun.file(entered).exists()); i++)
        await Bun.sleep(20);
      expect(await Bun.file(entered).exists()).toBe(true);
      await change();
    } finally {
      await rm(pause, { force: true });
    }
  };

  try {
    await Bun.write(
      join(home, ".config/agent-tools/login.json"),
      JSON.stringify({ app: site.url.origin, token: ownerToken }),
    );

    for (const box of machineToolboxes) {
      for (const tool of box.tools) {
        expect(tool.startsOff).toBe(true);
        expect(tool.onCallingMachine).toBe(true);
        for (const { permissions } of firstPresets()) {
          const columns = new Map(permissions.columns);
          columns.set(box.service, { reads: "allow", writes: "allow" });
          expect(
            mayCall(
              {
                kind: "agent",
                isWaiting: false,
                permissions: { ...permissions, columns },
              },
              box,
              tool,
            ),
          ).toBe("refuse");
        }
      }
    }
    const names = machineToolboxes.flatMap(({ tools }) =>
      tools.map(({ name }) => name),
    );
    // Coverage targets from the program references, independent of the catalog.
    for (const name of [
      "graphite_show_log",
      "graphite_restack_branches",
      "graphite_submit_downstack",
      "graphite_comment_on_pr",
      "graphite_request_reviewers",
      "graphite_request_team_reviewers",
      "graphite_rerequest_review",
      "tts_render_with_espeak",
      "tts_transcribe_phonemes",
      "tts_get_mbrola_phonemes",
    ]) {
      expect(names).toContain(name);
    }

    expect((await run(["tts", "list-voices"], {})).calls).toEqual([]);
    expect((await signedIn(["tts", "list-voices"])).calls).toEqual([]);
    expect((await signedIn(search(voices))).stderr).toContain(
      "is only for agents",
    );
    expect((await signedIn(["tts", "--help"])).stdout).not.toContain(
      "list-voices",
    );

    const add = async (setting: Setting) => {
      const token = `ata_${randomBytes(32).toString("base64url")}`;
      const name = `with-${setting}`;
      const code = await askForAgent(
        {
          tokenHash: hashOf(token),
          name,
          machine: "Test",
          system: "linux",
          runsAs: "fixture",
          inContainer: false,
          rootBy: null,
          readsTokenHashes: [],
        },
        "203.0.113.1",
      );
      const asked = await findMachineRequest(OWNER, code ?? "");
      if (typeof asked === "string") throw new Error(asked);
      await allowAgentRequest(
        OWNER,
        asked.id,
        null,
        change(
          NOTHING,
          { tool: voices, setting },
          { tool: checkout, setting },
          { tool: body, setting },
          { tool: diff, setting },
          { tool: mbrola, setting },
          { tool: log, setting },
          { tool: publish, setting },
          { tool: queue, setting },
          { tool: downstack, setting },
          { tool: restack, setting },
          { tool: phonemes, setting },
          { tool: espeak, setting },
          ...newCommands.map((tool) => ({ tool, setting })),
          { tool: "tts_list_audio_formats", setting },
          { tool: "tts_render_audio", setting },
          ...prCommands.map(([command]) => ({
            tool: `graphite_${command.replaceAll("-", "_")}`,
            setting,
          })),
          { part: "graphite", column: "reads", setting: "allow" },
        ),
      );
      await Bun.write(
        join(agents, `${name}.json`),
        JSON.stringify({
          app: site.url.origin,
          token,
          agent: name,
        }),
      );
      return token;
    };
    await add("off");
    expect((await as("off", "find-tools", voices)).stdout).not.toContain(
      voices,
    );
    const refused = await as("off", ...search(voices));
    expect(refused.stderr).toContain("not_allowed:");
    expect(refused.calls).toEqual([]);

    const privateMessage = "A private feedback message";
    const rejectedFeedback = await as(
      "off",
      "call-tool",
      feedback,
      "--input",
      JSON.stringify({ message: privateMessage, confirm: true }),
    );
    expect(rejectedFeedback.stderr).toContain("not_allowed:");
    expect(rejectedFeedback.calls).toEqual([]);
    const activity = await database.query(
      "select input, error_code from activity where tool = $1",
      [feedback],
    );
    expect(
      activity.rows.some(
        ({ input, error_code }) =>
          input?.message === `(${privateMessage.length} characters)` &&
          error_code === "not_allowed",
      ),
    ).toBe(true);
    expect(JSON.stringify(activity.rows)).not.toContain(privateMessage);

    const allowedToken = await add("allow");
    const allowed = await as("allow", "tts", "list-voices");
    expect(JSON.parse(allowed.stdout)).toMatchObject({
      voices: "Fixture Voice",
    });
    expect(allowed.calls).toEqual([
      [speaker, ...(speaker === "say" ? ["-v", "?"] : ["--voices"])],
    ]);
    const completed = await as("allow", "complete", "tts", "list-");
    expect(completed.stdout).toContain("list-voices");
    expect((await as("off", "complete", "tts", "list-")).stdout).not.toContain(
      "list-voices",
    );
    const missingConfirm = await as(
      "allow",
      "graphite",
      "checkout-branch",
      "--branch",
      "feat/a",
    );
    expect(missingConfirm.stderr).toContain("confirmation_required:");
    expect(missingConfirm.calls).toEqual([]);
    const rejectedFlag = await as(
      "allow",
      "graphite",
      "checkout-branch",
      "--branch=--force",
      "--confirm",
    );
    expect(rejectedFlag.stderr).toContain("invalid_input:");
    expect(rejectedFlag.calls).toEqual([]);

    const write = await as(
      "allow",
      "graphite",
      "checkout-branch",
      "--branch",
      "feat/a",
      "--confirm",
    );
    expect(write.calls).toEqual([
      ["gt", "checkout", "feat/a", "--no-interactive"],
    ]);
    expect(JSON.parse(write.stdout)).toEqual({
      message: "It worked. The owner has restricted this tool's output.",
    });

    for (const [command, flags, options] of [
      ...prCommands,
      [
        "request-team-reviewers",
        ["--teams=team,other"],
        ["--team-reviewers=team,other"],
      ],
      [
        "request-team-reviewers",
        ["--teams=org/team,another/other"],
        ["--reviewers=org/team,another/other"],
      ],
    ] as const) {
      const result = await as(
        "allow",
        "graphite",
        command,
        "--branch=feat/a",
        ...flags,
        "--confirm",
      );
      expect(result.stderr).toBe("");
      expect(result.calls).toEqual([
        [
          "gt",
          "submit",
          "--no-stack",
          "--update-only",
          "--no-edit",
          "--no-ai",
          "--branch=feat/a",
          ...options,
          "--no-interactive",
        ],
      ]);
    }
    if (process.platform === "linux") {
      const result = await as(
        "allow",
        "tts",
        "get-mbrola-phonemes",
        "--text=Hello there",
        "--voice=mb-us1",
      );
      expect(JSON.parse(result.stdout)).toMatchObject({ phonemes: "_ 100" });
      expect(result.calls).toEqual([
        ["espeak-ng", "-vmb-us1", "-s175", "--stdin", "-q", "--pho"],
      ]);
      for (const [tie, flag] of [
        ["default", "--tie"],
        ["z", "--tie=z"],
      ] as const) {
        const tied = await as(
          "allow",
          "tts",
          "transcribe-phonemes",
          "--text=Church",
          `--tie=${tie}`,
        );
        expect(JSON.parse(tied.stdout)).toMatchObject({ phonemes: "t͡ʃ" });
        expect(tied.calls).toEqual([
          ["espeak-ng", "-s175", "--stdin", "-q", "--ipa", flag],
        ]);
      }
      const conflicted = await as(
        "allow",
        "tts",
        "transcribe-phonemes",
        "--text=Church",
        "--tie=default",
        "--separator=_",
      );
      expect(conflicted.stderr).toContain(
        "Choose either a phoneme separator or a tie character",
      );
      expect(conflicted.calls).toEqual([]);
      const path = join(folder, "split.zip");
      const split = await as(
        "allow",
        "tts",
        "render-with-espeak",
        "--text=What? Yes!",
        "--punctuation-characters=?!",
        "--split-minutes=1",
        `--out=${path}`,
      );
      expect(split.exitCode).toBe(0);
      expect(split.calls).toEqual([
        [
          "espeak-ng",
          "--stdin",
          "--punct=?!",
          expect.stringMatching(/^-w.*speech\.wav$/),
          "--split=1",
        ],
      ]);
      const parts = await new Bun.Archive(await Bun.file(path).bytes()).files();
      expect([...parts.keys()]).toEqual(["speech_01.wav", "speech_02.wav"]);
      expect(await parts.get("speech_02.wav")?.text()).toBe("second WAV");
      expect(await readdir(join(folder, "tmp"))).toEqual([]);

      const renderEspeak = (...options: string[]) =>
        as(
          "allow",
          "tts",
          "render-with-espeak",
          "--text=Hello",
          "--stdout",
          ...options,
        );
      const legacy = await renderEspeak("--markup");
      expect(legacy.stdout).toBe("spoken: Hello");
      expect(legacy.calls).toEqual([
        [
          "espeak-ng",
          "--stdin",
          expect.stringMatching(/^-w.*speech\.wav$/),
          "-m",
        ],
      ]);
      const unsupported = await renderEspeak(
        "--pitch-range=32",
        "--deterministic",
        "--markup",
        "--break-scale=75",
      );
      expect(unsupported.stderr).toContain(
        "does not support -P, -D, --ssml-break",
      );
      expect(unsupported.calls).toEqual([["espeak-ng", "--help"]]);
      await writeFile(join(repo, "espeak-1.52"), "");
      const recent = await renderEspeak(
        "--pitch-range=0",
        "--deterministic",
        "--markup",
        "--break-scale=1",
      );
      expect(recent.stdout).toBe("spoken: Hello");
      expect(recent.calls).toEqual([
        ["espeak-ng", "--help"],
        [
          "espeak-ng",
          "--stdin",
          "-P0",
          "-D",
          expect.stringMatching(/^-w.*speech\.wav$/),
          "-m",
          "--ssml-break=1",
        ],
      ]);
      const zeroBreak = await renderEspeak("--markup", "--break-scale=0");
      expect(zeroBreak.exitCode).toBe(1);
      expect(zeroBreak.calls).toEqual([]);
      await writeFile(
        join(repo, "fixture.voice"),
        "name Fixture\nlanguage en\n",
      );
      const local = await as(
        "allow",
        "tts",
        "render-with-local-voice",
        "--text=Hello",
        "--voice-file=fixture.voice",
        "--stdout",
      );
      expect(local.stdout).toBe("spoken: Hello");
      expect(local.calls).toEqual([
        [
          "espeak-ng",
          "-vfixture.voice",
          "-s175",
          "--stdin",
          "--load",
          expect.stringMatching(/^-w.*speech\.wav$/),
        ],
      ]);
      const compiled = await as(
        "allow",
        "tts",
        "compile-phonemes-from-directory",
        "--source-directory=voice sources",
        "--confirm",
      );
      expect(compiled.exitCode).toBe(0);
      expect(compiled.calls).toEqual([
        ["espeak-ng", "--compile-phonemes=voice sources"],
      ]);
      const compileMbrola = () =>
        as("allow", "tts", "compile-mbrola", "--voice=mb-us1", "--confirm");
      const unsupportedMbrola = await compileMbrola();
      expect(unsupportedMbrola.exitCode).toBe(1);
      expect(unsupportedMbrola.calls).toEqual([["espeak-ng", "--help"]]);
      await writeFile(join(repo, "espeak-mbrola"), "");
      const supportedMbrola = await compileMbrola();
      expect(supportedMbrola.exitCode).toBe(0);
      expect(supportedMbrola.calls).toEqual([
        ["espeak-ng", "--help"],
        ["espeak-ng", "--compile-mbrola=mb-us1"],
      ]);
      const single = await as(
        "allow",
        "tts",
        "render-with-espeak",
        "--text=A",
        "--stdout",
      );
      expect(single.stdout).toBe("spoken: A");
      for (const [flags, expected] of [
        [[], []],
        [["--separator= "], ["--sep"]],
        [["--separator=z"], ["--sep=z"]],
      ] as const) {
        const unicode = await as(
          "allow",
          "tts",
          "transcribe-phonemes",
          "--text=café",
          ...flags,
        );
        expect(JSON.parse(unicode.stdout).phonemes).toBe("café");
        expect(unicode.calls).toEqual([
          ["espeak-ng", "-s175", "--stdin", "-q", "--ipa", ...expected],
        ]);
      }
      const played = await as(
        "allow",
        "tts",
        "play-speech",
        "--text=¡Sí!",
        "--confirm",
      );
      expect(played.exitCode).toBe(0);
      expect(await readFile(join(folder, "playback"), "utf8")).toBe("¡Sí!");
    }

    for (const [command, flags, expected] of [
      [
        "create-branch-on",
        ["--name=new", "--onto=feat/a", "--message=message"],
        ["create", "new", "--onto=feat/a", "--message=message", "--no-ai"],
      ],
      [
        "sync-all-trunks",
        ["--skip-restack"],
        ["sync", "--all", "--no-restack", "--no-delete-all"],
      ],
      ["sync-without-restack", [], ["sync", "--no-restack", "--no-delete-all"]],
      ["sync-and-clean-up", [], ["sync", "--delete-all"]],
      [
        "get-stack",
        ["--ref=71", "--downstack"],
        ["get", "71", "--no-checkout", "--downstack", "--no-delete-all"],
      ],
      [
        "get-stack-and-clean-up",
        ["--ref=71", "--downstack"],
        ["get", "71", "--no-checkout", "--downstack", "--delete-all"],
      ],
      [
        "submit-to-trunk",
        ["--target-trunk=release", "--branch=b"],
        [
          "submit",
          "--no-stack",
          "--no-edit",
          "--no-ai",
          "--target-trunk=release",
          "--branch=b",
        ],
      ],
      [
        "reset-commit-author",
        ["--branch=feat/a"],
        ["modify", "--reset-author", "--into=feat/a"],
      ],
      [
        "split-branch-by-paths",
        ["--pathspecs=src/*.ts\ndocs/quoted name.md"],
        ["split", "--by-file=src/*.ts", "--by-file=docs/quoted name.md"],
      ],
      [
        "resubmit-stack",
        ["--scope=downstack", "--branch=b"],
        [
          "submit",
          "--no-stack",
          "--always",
          "--no-edit",
          "--no-ai",
          "--branch=b",
        ],
      ],
    ] as const) {
      const result = await as(
        "allow",
        "graphite",
        command,
        ...flags,
        "--confirm",
      );
      expect(result.stderr, command).toBe("");
      expect(result.exitCode).toBe(0);
      expect(result.calls).toEqual([["gt", ...expected, "--no-interactive"]]);
    }
    const userConfig = join(home, ".config", "graphite", "user_config");
    await Bun.write(
      userConfig,
      JSON.stringify({ deleteMergedOrClosedBranchesInSync: true }),
    );
    try {
      for (const [command, flags] of [
        ["sync-all-trunks", []],
        ["sync-without-restack", []],
        ["get-stack", ["--ref=71"]],
      ] as const) {
        const result = await as(
          "allow",
          "graphite",
          command,
          ...flags,
          "--confirm",
        );
        expect(result.exitCode, command).toBe(1);
        expect(result.calls, command).toEqual([]);
      }
      expect(
        (await signedIn(["graphite", "sync-stack", "--confirm"])).calls,
      ).toEqual([["gt", "sync", "--no-interactive"]]);
    } finally {
      await rm(userConfig);
    }
    for (const [command, flags] of [
      ["sync-and-clean-up", []],
      ["get-stack-and-clean-up", ["--ref=71"]],
    ] as const) {
      const unconfirmed = await as("allow", "graphite", command, ...flags);
      expect(unconfirmed.exitCode).toBe(1);
      expect(unconfirmed.calls).toEqual([]);
    }

    for (const scope of ["current", "tracked", "all-trunks"]) {
      const result = await as(
        "allow",
        "graphite",
        "show-log",
        "--format=long",
        `--scope=${scope}`,
      );
      expect(result.stderr).toContain("Graphite's long log shows all branches");
      expect(result.calls).toEqual([]);
    }
    const long = await as(
      "allow",
      "graphite",
      "show-log",
      "--format=long",
      "--scope=all-branches",
    );
    expect(long.calls).toEqual([["gt", "log", "long", "--no-interactive"]]);
    const short = await as("allow", "graphite", "show-log", "--scope=current");
    expect(short.calls).toEqual([
      ["gt", "log", "short", "--stack", "--no-interactive"],
    ]);
    const plain = await as(
      "allow",
      "graphite",
      "show-log",
      "--format=default",
      "--scope=all-trunks",
    );
    expect(plain.calls).toEqual([["gt", "log", "--all", "--no-interactive"]]);
    const limited = await as(
      "allow",
      "graphite",
      "show-log",
      "--format=default",
      "--scope=current",
      "--steps=2",
      "--reverse",
      "--show-untracked",
    );
    expect(limited.calls).toEqual([
      [
        "gt",
        "log",
        "--stack",
        "--steps=2",
        "--reverse",
        "--show-untracked",
        "--no-interactive",
      ],
    ]);
    const classic = await as("allow", "graphite", "show-log", "--classic");
    expect(classic.calls).toEqual([
      ["gt", "log", "short", "--classic", "--no-interactive"],
    ]);
    for (const scope of ["only", "upstack", "downstack"]) {
      const restacked = await as(
        "allow",
        "graphite",
        "restack-branches",
        `--scope=${scope}`,
        "--branch=b",
        "--confirm",
      );
      expect(restacked.calls).toEqual([
        ["gt", "restack", `--${scope}`, "--branch=b", "--no-interactive"],
      ]);
    }

    const mac = (...args: string[]) =>
      run(["--as", "with-allow", "tts", ...args], { home, mac: true });
    for (const device of ["?", "Built-in", "USB Speakers", "99"]) {
      const rejected = await mac(
        "play-speech",
        "--text=Quiet",
        `--device=${device}`,
        "--confirm",
      );
      expect(rejected.exitCode).toBe(1);
      expect(rejected.calls).toEqual(
        device === "?" ? [] : [["say", "-a", "?"]],
      );
    }
    for (const device of ["47", "Built-in Output", "54"]) {
      const result = await mac(
        "play-speech",
        "--text=Hello",
        `--device=${device}`,
        "--confirm",
      );
      expect(result.exitCode).toBe(0);
      expect(result.calls).toEqual([
        ["say", "-a", "?"],
        [
          "say",
          "--rate=175",
          "--input-file=-",
          `--audio-device=${device === "54" ? 54 : 47}`,
        ],
      ]);
    }
    for (const [format, identifier] of [
      ["aiff", "AIFF"],
      ["wav", "WAVE"],
      ["caf", "caff"],
      ["m4a", "m4af"],
    ] as const) {
      const query = await mac("list-audio-formats", `--format=${format}`);
      expect(query.calls).toEqual([
        ["say", `--file-format=${identifier}`, "--data-format=?"],
      ]);
    }
    const rates = await mac(
      "list-audio-formats",
      "--format=m4a",
      "--list=bit-rates",
    );
    expect(JSON.parse(rates.stdout)).toMatchObject({
      bitRates: "128000 192000",
    });
    expect(rates.calls).toEqual([
      [
        "say",
        "--file-format=m4af",
        "--bit-rate=?",
        expect.stringMatching(/^--output-file=.*speech\.m4a$/),
        "--input-file=-",
      ],
    ]);
    const rendered = await mac(
      "render-audio",
      "--format=m4a",
      "--text=Hello there",
      "--voice=Alex",
      "--encoding=aac",
      "--sample-rate=44100",
      "--channels=2",
      "--bit-rate=128000",
      "--quality=0",
      "--stdout",
    );
    expect(rendered.stdout).toBe("spoken: Hello there");
    expect(rendered.calls).toEqual([
      [
        "say",
        "--voice=Alex",
        "--rate=175",
        "--input-file=-",
        expect.stringMatching(/^--output-file=.*speech\.m4a$/),
        "--file-format=m4af",
        "--data-format=aac@44100",
        "--channels=2",
        "--bit-rate=128000",
        "--quality=0",
      ],
    ]);

    const caller = await signedInAt(
      "GET /api/tools",
      new Request(site.url, {
        headers: { authorization: `Bearer ${allowedToken}` },
      }),
    );
    if (caller instanceof Response) throw new Error("Expected a CLI agent.");
    const mcp = await connectAs(caller);
    try {
      expect(
        (await mcp.listTools()).tools.map(({ name }) => name),
      ).not.toContain(voices);
      expect(
        (await mcp.callTool({ name: voices, arguments: {} })).isError,
      ).toBe(true);
    } finally {
      await mcp.close();
    }

    expect(
      await countAsUnnamed(OWNER, "laptop", [machineId], null, NOTHING),
    ).toMatchObject({
      agentId: expect.any(String),
    });
    expect((await signedIn(search(voices))).stderr).toContain("Unnamed");

    await add("ask");
    const action = as("ask", ...search(voices));
    const waiting = await waitFor(voices);
    expect(await readFile(join(folder, "calls"), "utf8")).toBe("");
    const shown = await describeRequest(waiting);
    if (!shown) throw new Error("The request can't be approved.");
    expect(shown.preview).toContain(repo);
    expect((await approve(OWNER, waiting.id, shown.seen)).status).toBe("done");
    expect(JSON.parse((await action).stdout)).toMatchObject({
      voices: "Fixture Voice",
    });
    for (const [tool, flag] of [
      [body, "--body"],
      [diff, "--diff"],
    ] as const) {
      const captured = `Words shown to the owner for ${tool}`;
      const later = `New words added after capture for ${tool}`;
      await writeFile(join(repo, "graphite-output"), captured);
      const command = as("ask", ...search(tool));
      const request = await waitFor(tool);
      const review = await describeRequest(request);
      expect(review?.preview).toBe(captured);
      if (!review)
        throw new Error("The captured Graphite output can't be approved.");

      // Even after the owner has seen the result, the local repository can change.
      await writeFile(join(repo, "graphite-output"), later);
      expect((await approve(OWNER, request.id, review.seen)).status).toBe(
        "done",
      );
      const result = await command;
      expect(JSON.parse(result.stdout)).toMatchObject({ output: captured });
      expect(result.stdout).not.toContain(later);
      expect(result.calls).toEqual([["gt", "info", flag, "--no-interactive"]]);

      const audit = await database.query(
        "select input from activity where tool = $1",
        [tool],
      );
      expect(JSON.stringify(audit.rows)).not.toContain(captured);
    }
    const revision = (await Bun.$`git -C ${repo} rev-parse b`.text()).trim();
    const queueCall = as(
      "ask",
      "graphite",
      "queue-stack",
      "--branch=feat/a",
      "--confirm",
    );
    const queueRequest = await waitFor(queue);
    const queueReview = await describeRequest(queueRequest);
    if (!queueReview) throw new Error("Missing stack preview.");
    expect(queueReview.preview).toContain("Checked out: b");
    expect(queueReview.preview).toContain(`Trunk: main @ ${revision}`);
    expect(queueReview.preview).toContain(
      `feat/a @ ${revision} (parent: main)`,
    );
    expect(queueReview.preview).toContain(`b @ ${revision} (parent: feat/a)`);
    expect(queueReview.preview).toContain(`c @ ${revision} (parent: feat/a)`);
    expect(queueReview.preview).toContain("Pull request #71 (Draft)");
    expect(queueReview.preview).not.toContain("other @");

    await Bun.$`git -C ${repo} switch -q other`;
    expect(
      (await approve(OWNER, queueRequest.id, queueReview.seen)).status,
    ).toBe("done");
    const refusedQueue = await queueCall;
    expect(refusedQueue.stderr).toContain(
      "state changed while waiting for approval",
    );
    expect(
      refusedQueue.calls.filter((args) => args[1] === "state"),
    ).toHaveLength(4);
    expect(refusedQueue.calls.some((args) => args[1] === "submit")).toBe(false);
    await Bun.$`git -C ${repo} switch -q b`;

    const publishCall = as(
      "ask",
      "graphite",
      "publish-stack",
      "--branch=feat/a",
      "--confirm",
    );
    const publishRequest = await waitFor(publish);
    const publishReview = await describeRequest(publishRequest);
    if (!publishReview) throw new Error("Missing revised stack preview.");
    await Bun.$`git -C ${repo} -c user.name=Test -c user.email=test@example.com commit --quiet --allow-empty -m advance`;
    expect(
      (await approve(OWNER, publishRequest.id, publishReview.seen)).status,
    ).toBe("done");
    const refusedPublish = await publishCall;
    expect(refusedPublish.stderr).toContain(
      "state changed while waiting for approval",
    );
    expect(refusedPublish.calls.some((args) => args.includes("submit"))).toBe(
      false,
    );

    const approvedCall = as(
      "ask",
      "graphite",
      "publish-stack",
      "--branch=feat/a",
      "--confirm",
    );
    const approvedRequest = await waitFor(publish);
    const approvedReview = await describeRequest(approvedRequest);
    if (!approvedReview) throw new Error("Missing unchanged stack preview.");
    expect(
      (await approve(OWNER, approvedRequest.id, approvedReview.seen)).status,
    ).toBe("done");
    const approvedPublish = await approvedCall;
    expect(approvedPublish.exitCode).toBe(0);
    expect(approvedPublish.stderr).toContain("Keep this CLI open");
    expect(approvedPublish.calls.at(-1)).toEqual([
      "gt",
      "submit",
      "--branch=feat/a",
      "--stack",
      "--publish",
      "--no-edit",
      "--no-ai",
      "--target-trunk=main",
      "--no-interactive",
    ]);

    const tip = (await Bun.$`git -C ${repo} rev-parse b`.text()).trim();
    const commentCall = as(
      "ask",
      "graphite",
      "comment-on-pr",
      "--message=Looks good",
      "--confirm",
    );
    const commentRequest = await waitFor("graphite_comment_on_pr");
    const commentReview = await describeRequest(commentRequest);
    if (!commentReview) throw new Error("Missing implicit downstack preview.");
    expect(commentReview.preview).toContain("Submit downstack at: b");
    expect(commentReview.preview).toContain(`b @ ${tip} (parent: feat/a)`);
    expect(commentReview.preview).toContain(
      `feat/a @ ${revision} (parent: main)`,
    );
    expect(commentReview.preview).not.toContain("c @");
    await Bun.$`git -C ${repo} switch -q c`;
    expect(
      (await approve(OWNER, commentRequest.id, commentReview.seen)).status,
    ).toBe("done");
    const refusedComment = await commentCall;
    expect(refusedComment.stderr).toContain(
      "state changed while waiting for approval",
    );
    expect(refusedComment.calls.some((args) => args.includes("submit"))).toBe(
      false,
    );

    const downstackCall = as(
      "ask",
      "graphite",
      "submit-downstack",
      "--branch=c",
      "--confirm",
    );
    const downstackRequest = await waitFor(downstack);
    const downstackReview = await describeRequest(downstackRequest);
    if (!downstackReview)
      throw new Error("Missing explicit downstack preview.");
    expect(downstackReview.preview).toContain(
      `c @ ${revision} (parent: feat/a)`,
    );
    expect(downstackReview.preview).not.toContain("b @");
    await Bun.$`git -C ${repo} -c user.name=Test -c user.email=test@example.com commit --quiet --allow-empty -m advance-downstack`;
    expect(
      (await approve(OWNER, downstackRequest.id, downstackReview.seen)).status,
    ).toBe("done");
    const refusedDownstack = await downstackCall;
    expect(refusedDownstack.stderr).toContain(
      "state changed while waiting for approval",
    );
    expect(refusedDownstack.calls.some((args) => args.includes("submit"))).toBe(
      false,
    );

    const reviewCall = as("ask", "graphite", "rerequest-review", "--confirm");
    const reviewRequest = await waitFor("graphite_rerequest_review");
    const approvedReviewRequest = await describeRequest(reviewRequest);
    if (!approvedReviewRequest)
      throw new Error("Missing unchanged downstack preview.");
    expect(
      (await approve(OWNER, reviewRequest.id, approvedReviewRequest.seen))
        .status,
    ).toBe("done");
    const approvedRerequest = await reviewCall;
    expect(approvedRerequest.exitCode).toBe(0);
    expect(approvedRerequest.calls.at(-1)).toEqual([
      "gt",
      "submit",
      "--no-stack",
      "--update-only",
      "--no-edit",
      "--no-ai",
      "--branch=c",
      "--target-trunk=main",
      "--rerequest-review",
      "--no-interactive",
    ]);

    const pop = "graphite_pop_branch";
    const popCall = () => as("ask", "graphite", "pop-branch", "--confirm");
    const {
      rows: [agent],
    } = await database.query<{ id: string }>(
      "select id from agents where user_id = $1 and name = $2",
      [OWNER, "with-ask"],
    );
    if (!agent) throw new Error("Missing Ask agent.");
    const counts = () => countWeek(OWNER, agent.id);
    const beforePop = await counts();
    const deniesPop = popCall();
    const deniedRequest = await waitFor(pop);
    expect((await deny(OWNER, deniedRequest.id)).status).toBe("denied");
    expect((await deniesPop).calls.some((args) => args[1] === "pop")).toBe(
      false,
    );
    expect(await counts()).toEqual({
      ...beforePop,
      asked: beforePop.asked + 1,
      denied: beforePop.denied + 1,
    });
    expect(
      (await listCalls(OWNER)).filter(({ tool }) => tool === pop),
    ).toMatchObject([
      {
        approvalId: deniedRequest.id,
        approval: "denied",
        errorCode: "approval_required",
      },
    ]);
    expect((await listLastCalls(OWNER)).some(({ tool }) => tool === pop)).toBe(
      false,
    );

    const approvesPop = popCall();
    const approvedPop = await waitFor(pop);
    const popReview = await describeRequest(approvedPop);
    if (!popReview) throw new Error("Missing pop preview.");
    expect((await approve(OWNER, approvedPop.id, popReview.seen)).status).toBe(
      "done",
    );
    expect((await approvesPop).calls.at(-1)).toEqual([
      "gt",
      "pop",
      "--no-interactive",
    ]);
    expect(await counts()).toEqual({
      calls: beforePop.calls + 1,
      asked: beforePop.asked + 2,
      denied: beforePop.denied + 1,
    });
    expect(
      (await listCalls(OWNER))
        .filter(({ tool }) => tool === pop)
        .every(({ approvalId }) => approvalId !== null),
    ).toBe(true);
    expect(
      (await listCalls(OWNER)).filter(
        ({ tool, errorCode }) => tool === pop && errorCode === null,
      ),
    ).toMatchObject([{ approvalId: approvedPop.id, approval: "done" }]);
    expect((await listLastCalls(OWNER)).some(({ tool }) => tool === pop)).toBe(
      true,
    );

    await Bun.$`git -C ${repo} branch same-tip`;
    const latePop = popCall();
    const latePopRequest = await waitFor(pop);
    const latePopReview = await describeRequest(latePopRequest);
    if (!latePopReview) throw new Error("Missing pop preview before recheck.");
    await duringRecheck(
      latePopRequest.id,
      latePopReview.seen,
      () => Bun.$`git -C ${repo} switch -q same-tip`,
    );
    const refusedLatePop = await latePop;
    expect(refusedLatePop.stderr).toContain(
      "state changed while waiting for approval",
    );
    expect(refusedLatePop.calls.some((args) => args[1] === "pop")).toBe(false);
    await Bun.$`git -C ${repo} switch -q c`;

    const lateSubmit = as(
      "ask",
      "graphite",
      "submit-downstack",
      "--branch=c",
      "--confirm",
    );
    const lateSubmitRequest = await waitFor(downstack);
    const lateSubmitReview = await describeRequest(lateSubmitRequest);
    if (!lateSubmitReview)
      throw new Error("Missing submit preview before recheck.");
    await duringRecheck(
      lateSubmitRequest.id,
      lateSubmitReview.seen,
      () =>
        Bun.$`git -C ${repo} -c user.name=Test -c user.email=test@example.com commit --quiet --allow-empty -m during-recheck`,
    );
    const refusedLateSubmit = await lateSubmit;
    expect(refusedLateSubmit.stderr).toContain(
      "state changed while waiting for approval",
    );
    expect(refusedLateSubmit.calls.some((args) => args[1] === "submit")).toBe(
      false,
    );

    const graphFile = join(folder, "graphite-state");
    const cleanup = as("ask", "graphite", "sync-and-clean-up", "--confirm");
    const cleanupRequest = await waitFor("graphite_sync_and_clean_up");
    const cleanupReview = await describeRequest(cleanupRequest);
    if (!cleanupReview) throw new Error("Missing cleanup preview.");
    expect(cleanupReview.preview).toContain(
      "deletes eligible local branches for merged or closed pull requests",
    );
    expect(cleanupReview.preview).toContain("Pull request #71 (Draft)");
    expect(cleanupReview.preview).toContain("feat/a @ ");
    expect(cleanupReview.preview).toContain("b @ ");
    expect(
      (await approve(OWNER, cleanupRequest.id, cleanupReview.seen)).status,
    ).toBe("done");
    expect((await cleanup).calls.at(-1)).toEqual([
      "gt",
      "sync",
      "--delete-all",
      "--no-interactive",
    ]);
    const getCleanup = as(
      "ask",
      "graphite",
      "get-stack-and-clean-up",
      "--ref=71",
      "--confirm",
    );
    const getCleanupRequest = await waitFor("graphite_get_stack_and_clean_up");
    const getCleanupReview = await describeRequest(getCleanupRequest);
    if (!getCleanupReview) throw new Error("Missing get cleanup preview.");
    expect(getCleanupReview.preview).not.toContain("unreviewed-cleanup");
    try {
      await Bun.$`git -C ${repo} branch unreviewed-cleanup`;
      await writeFile(
        graphFile,
        JSON.stringify({
          ...JSON.parse(STATE),
          "unreviewed-cleanup": { trunk: false, parents: [{ ref: "main" }] },
        }),
      );
      expect(
        (await approve(OWNER, getCleanupRequest.id, getCleanupReview.seen))
          .status,
      ).toBe("done");
      const stopped = await getCleanup;
      expect(stopped.stderr).toContain(
        "state changed while waiting for approval",
      );
      expect(stopped.calls.some((args) => args[1] === "get")).toBe(false);
    } finally {
      await Bun.$`git -C ${repo} branch -D unreviewed-cleanup`;
      await rm(graphFile, { force: true });
    }

    await Bun.$`git -C ${repo} switch -q main`;
    const childOfTrunk = { trunk: false, parents: [{ ref: "main" }] };
    const trunkWithChild = (name: string) =>
      writeFile(
        graphFile,
        JSON.stringify({ main: { trunk: true }, [name]: childOfTrunk }),
      );
    const aRevision = (
      await Bun.$`git -C ${repo} rev-parse feat/a`.text()
    ).trim();
    try {
      for (const command of ["go-up", "go-to-top"]) {
        await trunkWithChild("feat/a");
        const call = as("ask", "graphite", command, "--confirm");
        const request = await waitFor(
          `graphite_${command.replaceAll("-", "_")}`,
        );
        const review = await describeRequest(request);
        if (!review) throw new Error("Missing navigation preview.");
        expect(review.preview).toContain(
          `Checkout destination: feat/a @ ${aRevision}`,
        );
        await trunkWithChild("other");
        expect((await approve(OWNER, request.id, review.seen)).status).toBe(
          "done",
        );
        const refused = await call;
        expect(refused.stderr).toContain(
          "state changed while waiting for approval",
        );
        expect(
          refused.calls.some((args) =>
            ["up", "top", "checkout"].includes(args[1] ?? ""),
          ),
        ).toBe(false);
      }
      await writeFile(
        graphFile,
        JSON.stringify({
          main: { trunk: true },
          "feat/a": childOfTrunk,
          b: { trunk: false, parents: [{ ref: "feat/a" }] },
        }),
      );
      for (const [command, start, flags, destination] of [
        ["go-up", "main", [], "feat/a"],
        ["go-down", "feat/a", [], "main"],
        ["go-up", "main", ["--steps=2"], "b"],
        ["go-down", "b", ["--steps=2"], "main"],
        ["go-to-top", "main", [], "b"],
        ["go-to-bottom", "b", [], "feat/a"],
      ] as const) {
        await Bun.$`git -C ${repo} switch -q ${start}`;
        const revision = (
          await Bun.$`git -C ${repo} rev-parse ${destination}`.text()
        ).trim();
        const call = as("ask", "graphite", command, ...flags, "--confirm");
        const request = await waitFor(
          `graphite_${command.replaceAll("-", "_")}`,
        );
        const review = await describeRequest(request);
        if (!review) throw new Error("Missing navigation preview.");
        expect(review.preview, command).toContain(
          `Checkout destination: ${destination} @ ${revision}`,
        );
        expect((await approve(OWNER, request.id, review.seen)).status).toBe(
          "done",
        );
        expect((await call).calls.at(-1)).toEqual([
          "gt",
          "checkout",
          destination,
          "--no-interactive",
        ]);
      }
      for (const [command, start] of [
        ["go-up", "b"],
        ["go-down", "main"],
      ] as const) {
        await Bun.$`git -C ${repo} switch -q ${start}`;
        const call = as("ask", "graphite", command, "--confirm");
        const request = await waitFor(
          `graphite_${command.replaceAll("-", "_")}`,
        );
        const review = await describeRequest(request);
        if (!review) throw new Error("Missing navigation boundary preview.");
        expect((await approve(OWNER, request.id, review.seen)).status).toBe(
          "done",
        );
        const stopped = await call;
        expect(stopped.exitCode).toBe(1);
        expect(stopped.stderr).toContain("It didn't work.");
        expect(
          stopped.calls.some((args) =>
            ["up", "down", "checkout"].includes(args[1] ?? ""),
          ),
        ).toBe(false);
      }
    } finally {
      await rm(graphFile, { force: true });
      await Bun.$`git -C ${repo} switch -q c`;
    }
    const childOfA = { trunk: false, parents: [{ ref: "feat/a" }] };
    const childOfB = { trunk: false, parents: [{ ref: "b" }] };
    const bRevision = (await Bun.$`git -C ${repo} rev-parse b`.text()).trim();
    const nextRevision = (
      await Bun.$`git -C ${repo} rev-parse c`.text()
    ).trim();
    expect(nextRevision).not.toBe(bRevision);
    await Bun.$`git -C ${repo} switch -q main`;
    try {
      for (const [flags, change] of [
        [
          ["--branch=main"],
          () => Bun.$`git -C ${repo} update-ref refs/heads/b ${nextRevision}`,
        ],
        [
          [],
          () =>
            writeFile(
              graphFile,
              JSON.stringify({ ...JSON.parse(STATE), other: childOfA }),
            ),
        ],
      ] as const) {
        const call = as(
          "ask",
          "graphite",
          "restack-branches",
          "--scope=upstack",
          ...flags,
          "--confirm",
        );
        const request = await waitFor(restack);
        const review = await describeRequest(request);
        if (!review) throw new Error("Missing restack preview.");
        expect(review.preview).toContain(`feat/a @ ${aRevision}`);
        expect(review.preview).toContain(`b @ ${bRevision}`);
        await change();
        expect((await approve(OWNER, request.id, review.seen)).status).toBe(
          "done",
        );
        const refused = await call;
        expect(refused.stderr).toContain(
          "state changed while waiting for approval",
        );
        expect(refused.calls.some((args) => args[1] === "restack")).toBe(false);
        await Bun.$`git -C ${repo} update-ref refs/heads/b ${bRevision}`;
      }
    } finally {
      await Bun.$`git -C ${repo} update-ref refs/heads/b ${bRevision}`;
      await rm(graphFile, { force: true });
      await Bun.$`git -C ${repo} switch -q c`;
    }
    for (const [command, branch, operation, change] of [
      ["queue-stack", "feat/a", "submit", { other: childOfA }],
      ["submit-downstack", "c", "submit", { c: childOfB }],
      ["delete-branch", "c", "delete", { c: childOfB }],
    ] as const) {
      const call = as(
        "ask",
        "graphite",
        command,
        `--branch=${branch}`,
        "--confirm",
      );
      const request = await waitFor(`graphite_${command.replaceAll("-", "_")}`);
      const review = await describeRequest(request);
      if (!review) throw new Error("Missing Graphite topology preview.");
      try {
        await duringRecheck(request.id, review.seen, () =>
          writeFile(
            graphFile,
            JSON.stringify({ ...JSON.parse(STATE), ...change }),
          ),
        );
        const refused = await call;
        expect(refused.stderr).toContain(
          "state changed while waiting for approval",
        );
        expect(refused.calls.some((args) => args[1] === operation)).toBe(false);
      } finally {
        await rm(graphFile, { force: true });
      }
    }

    const insert = (setting: Setting) =>
      as(
        setting,
        "graphite",
        "insert-branch",
        "--name=inserted",
        "--message=Insert it",
        "--confirm",
      );
    await Bun.$`git -C ${repo} switch -q main`;
    try {
      const insertion = insert("ask");
      const request = await waitFor("graphite_insert_branch");
      const review = await describeRequest(request);
      if (!review) throw new Error("Missing insertion from trunk preview.");
      expect(review.preview).toContain(`Insert before: feat/a @ ${aRevision}`);
      expect(review.preview).toContain(`b @ ${bRevision} (parent: feat/a)`);
      await Bun.$`git -C ${repo} update-ref refs/heads/b ${nextRevision}`;
      expect((await approve(OWNER, request.id, review.seen)).status).toBe(
        "done",
      );
      const refused = await insertion;
      expect(refused.stderr).toContain(
        "state changed while waiting for approval",
      );
      expect(refused.calls.some((args) => args[1] === "create")).toBe(false);
    } finally {
      await Bun.$`git -C ${repo} update-ref refs/heads/b ${bRevision}`;
    }
    await Bun.$`git -C ${repo} switch -q b`;
    const noChild = await insert("allow");
    expect(noChild.exitCode).toBe(1);
    expect(noChild.calls.some((args) => args[1] === "create")).toBe(false);
    const insertState = { ...JSON.parse(STATE), c: childOfB };
    try {
      await writeFile(
        graphFile,
        JSON.stringify({ ...insertState, other: childOfB }),
      );
      const many = await insert("allow");
      expect(many.exitCode).toBe(1);
      expect(many.calls.some((args) => args[1] === "create")).toBe(false);
      await writeFile(graphFile, JSON.stringify(insertState));
      const insertion = insert("ask");
      const request = await waitFor("graphite_insert_branch");
      const review = await describeRequest(request);
      if (!review) throw new Error("Missing insertion point.");
      expect(review.preview).toMatch(
        /Insert before: c @ [0-9a-f]+ \(child of b\)/,
      );
      expect((await approve(OWNER, request.id, review.seen)).status).toBe(
        "done",
      );
      expect((await insertion).calls.at(-1)).toEqual([
        "gt",
        "create",
        "inserted",
        "--insert",
        "--message=Insert it",
        "--no-ai",
        "--no-interactive",
      ]);
    } finally {
      await rm(graphFile, { force: true });
      await Bun.$`git -C ${repo} switch -q c`;
    }
    for (const [tool, command, operation] of [
      ["graphite_pop_branch", "pop-branch", "pop"],
      ["graphite_fold_branch_and_close_pr", "fold-branch-and-close-pr", "fold"],
    ] as const) {
      const revision = (await Bun.$`git -C ${repo} rev-parse c`.text()).trim();
      const call = as("ask", "graphite", command, "--confirm");
      const request = await waitFor(tool);
      const review = await describeRequest(request);
      if (!review) throw new Error("Missing checkout preview.");
      expect(review.preview).toContain(`Checked out: c @ ${revision}`);
      expect(review.preview).toContain("(parent: feat/a)");
      expect(review.preview).toContain("Pull request #71 (Draft)");
      await Bun.$`git -C ${repo} switch -q b`;
      expect((await approve(OWNER, request.id, review.seen)).status).toBe(
        "done",
      );
      const refused = await call;
      expect(refused.stderr).toContain(
        "state changed while waiting for approval",
      );
      expect(refused.calls.some((args) => args[1] === operation)).toBe(false);
      await Bun.$`git -C ${repo} switch -q c`;
    }

    const noPr = join(folder, "no-pr-info");
    for (const [command, operation] of [
      ["fold-branch-and-close-pr", "fold"],
      ["submit-downstack", "submit"],
      ["sync-and-clean-up", "sync"],
    ] as const) {
      await writeFile(noPr, "");
      try {
        const call = as("ask", "graphite", command, "--confirm");
        const request = await waitFor(
          `graphite_${command.replaceAll("-", "_")}`,
        );
        const review = await describeRequest(request);
        if (!review) throw new Error("Missing pull request preview.");
        expect(review.preview).toContain("No associated pull request");
        await duringRecheck(request.id, review.seen, () => rm(noPr), "state");
        const stopped = await call;
        expect(stopped.stderr).toContain(
          "state changed while waiting for approval",
        );
        expect(stopped.calls.some((args) => args[1] === operation)).toBe(false);
      } finally {
        await rm(noPr, { force: true });
      }
    }

    const target = (name: string, overrides: Record<string, string> = {}) =>
      writeFile(
        join(repo, ".git/.graphite_repo_config"),
        JSON.stringify({
          trunk: "main",
          trunks: [{ name: "main", targetTrunk: name }],
          ...overrides,
        }),
      );
    await target("release");
    const changedTrunk = as(
      "ask",
      "graphite",
      "submit-downstack",
      "--branch=c",
      "--confirm",
    );
    const changedTrunkRequest = await waitFor(downstack);
    const changedTrunkReview = await describeRequest(changedTrunkRequest);
    if (!changedTrunkReview) throw new Error("Missing remote trunk preview.");
    expect(changedTrunkReview.preview).toContain(
      "Remote target trunk: release",
    );
    await target("main");
    expect(
      (await approve(OWNER, changedTrunkRequest.id, changedTrunkReview.seen))
        .status,
    ).toBe("done");
    const refusedTrunk = await changedTrunk;
    expect(refusedTrunk.stderr).toContain(
      "state changed while waiting for approval",
    );
    expect(refusedTrunk.calls.some((args) => args[1] === "submit")).toBe(false);

    const credentialUrl =
      "https://fixture-user:fixture-token@github.com/acme/fixture.git?query-secret=fixture-value";
    const originalUrl = "https://github.com/acme/fixture.git";
    const otherUrl = "https://github.com/acme/replacement.git";
    await writeFile(noPr, "");
    try {
      const changePush = () =>
        Bun.$`git -C ${repo} config remote.origin.pushurl ${otherUrl}`;
      for (const [change, late] of [
        [() => Bun.$`git -C ${repo} remote set-url origin ${otherUrl}`, false],
        [changePush, false],
        [changePush, true],
        [() => target("main", { owner: "replacement-owner" }), false],
        [() => target("main", { owner: "replacement-owner" }), true],
      ] as const) {
        await target("main");
        await Bun.$`git -C ${repo} remote set-url origin ${credentialUrl}`;
        await Bun.$`git -C ${repo} config remote.origin.pushurl ${credentialUrl}`;
        const call = as("ask", "graphite", "submit-downstack", "--confirm");
        const request = await waitFor(downstack);
        const review = await describeRequest(request);
        if (!review) throw new Error("Missing repository preview.");
        expect(review.preview).toContain(
          "Repository: acme/fixture, remote origin (github.com/acme/fixture)",
        );
        expect(review.preview).toContain("No associated pull request");
        for (const secret of [
          "fixture-user",
          "fixture-token",
          "query-secret",
          "fixture-value",
        ]) {
          expect(review.preview).not.toContain(secret);
        }
        if (late) {
          await duringRecheck(request.id, review.seen, change, "state");
        } else {
          await change();
          expect((await approve(OWNER, request.id, review.seen)).status).toBe(
            "done",
          );
        }
        const refused = await call;
        expect(refused.stderr).toContain(
          "state changed while waiting for approval",
        );
        expect(refused.calls.some((args) => args[1] === "submit")).toBe(false);
        expect(`${refused.stdout}${refused.stderr}`).not.toContain(
          "fixture-token",
        );
      }
    } finally {
      await Bun.$`git -C ${repo} remote set-url origin ${originalUrl}`;
      await Bun.$`git -C ${repo} config --unset-all remote.origin.pushurl`;
      await rm(noPr, { force: true });
    }

    await writeFile(
      join(repo, ".git/.graphite_repo_config"),
      JSON.stringify({ trunks: [{ name: "main", targetTrunk: null }] }),
    );
    const unresolved = as("ask", "graphite", "submit-downstack", "--confirm");
    const unresolvedRequest = await waitFor(downstack);
    await expect(describeRequest(unresolvedRequest)).rejects.toThrow(
      "explicit remote target trunk",
    );
    await expect(
      approve(OWNER, unresolvedRequest.id, "unseen"),
    ).rejects.toThrow("explicit remote target trunk");
    expect((await deny(OWNER, unresolvedRequest.id)).status).toBe("denied");
    expect((await unresolved).calls.some((args) => args[1] === "submit")).toBe(
      false,
    );

    await target("release");
    const submitting = [
      ["publish-stack", ["--branch=c"], "release"],
      ["queue-stack", ["--branch=c"], "release"],
      ["submit-downstack", [], "release"],
      ["submit-to-trunk", ["--target-trunk=explicit-base"], "explicit-base"],
      ["resubmit-stack", ["--scope=downstack"], "release"],
      ...prCommands.map(
        ([command, flags]) => [command, flags, "release"] as const,
      ),
    ] as const;
    expect(
      submitting
        .map(([command]) => `graphite_${command.replaceAll("-", "_")}`)
        .sort(),
    ).toEqual(
      agentMachineTools
        .filter((tool) =>
          Object.hasOwn(tool.inputSchema.properties ?? {}, "targetTrunk"),
        )
        .map(({ name }) => name)
        .sort(),
    );
    for (const [command, flags, remoteTrunk] of submitting) {
      const call = as("ask", "graphite", command, ...flags, "--confirm");
      const request = await waitFor(`graphite_${command.replaceAll("-", "_")}`);
      const review = await describeRequest(request);
      if (!review) throw new Error("Missing submission preview.");
      expect(review.preview).toContain(`Remote target trunk: ${remoteTrunk}`);
      expect((await approve(OWNER, request.id, review.seen)).status).toBe(
        "done",
      );
      const submitted = await call;
      expect(submitted.exitCode).toBe(0);
      const args = submitted.calls.at(-1);
      expect(args).toContain("submit");
      expect(args?.filter((arg) => arg.startsWith("--target-trunk="))).toEqual([
        `--target-trunk=${remoteTrunk}`,
      ]);
    }

    const tracked = 'tracked "quotes".txt';
    await writeFile(join(repo, tracked), "Original disk bytes");
    await Bun.$`git -C ${repo} add -- ${tracked}`;
    await Bun.$`git -C ${repo} -c user.name=Test -c user.email=test@example.com commit -qm tracked`;
    await mkdir(join(repo, "new folder"));
    const untracked = "new folder/unstaged.txt";
    for (const [command, path, changedFile, late] of [
      ["restore-file", tracked, tracked, false],
      ["restore-file", tracked, tracked, true],
      ["stage-file", "new folder", untracked, false],
      ["stage-file", "new folder", untracked, true],
    ] as const) {
      await writeFile(join(repo, changedFile), "First edit");
      const before = await Bun.$`git -C ${repo} status --short`.text();
      const call = as(
        "ask",
        "graphite",
        command,
        `--path=${path}`,
        "--confirm",
      );
      const request = await waitFor(`graphite_${command.replaceAll("-", "_")}`);
      const review = await describeRequest(request);
      if (!review) throw new Error("Missing working-copy preview.");
      expect(review.preview).toContain(
        "Working copy and index: 1 paths, sha256:",
      );
      expect(review.preview).toContain(JSON.stringify(changedFile));
      expect(review.preview).not.toContain("First edit");
      const edit = async () => {
        await writeFile(join(repo, changedFile), "Later edit");
        expect(await Bun.$`git -C ${repo} status --short`.text()).toBe(before);
      };
      if (late) {
        await duringRecheck(request.id, review.seen, edit, "state");
      } else {
        await edit();
        expect((await approve(OWNER, request.id, review.seen)).status).toBe(
          "done",
        );
      }
      const refused = await call;
      expect(refused.stderr).toContain(
        "state changed while waiting for approval",
      );
      expect(await readFile(join(repo, changedFile), "utf8")).toBe(
        "Later edit",
      );
      expect(
        (await Bun.$`git -C ${repo} diff --cached --name-only`.text()).trim(),
      ).toBe("");
    }
  } finally {
    site.stop(true);
    await stop();
  }
}, 360_000);
