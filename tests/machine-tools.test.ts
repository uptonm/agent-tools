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
import { agentMachineTools, machineTools } from "@agent-tools/catalog/machine";
import { type Setting, ToolError } from "@agent-tools/internal";
import { runProgram } from "@agent-tools/internal/program";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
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
const FAKES: Record<string, string> = {
  gt: `
    if (args[0] === "state") console.log(${JSON.stringify(STATE)});
    else if (args.includes("--branch=loose")) fail(${JSON.stringify(UNTRACKED)});
    else if (args[0] === "info" && (args.includes("--body") || args.includes("--diff"))) {
      console.log(await Bun.file("graphite-output").text());
    }
    else if (args[0] === "info") console.log(${JSON.stringify(INFO)});
    else if (args[0] === "restack") { console.log(${JSON.stringify(CONFLICT)}); process.exit(1); }
    else console.log("done");`,
  [speaker]: `
    if (args.includes("--voices") || args.includes("?")) {
      console.log("Fixture Voice");
      process.exit(0);
    }
    if (args.includes("--pho") && args.includes("-q") && await Bun.stdin.text() === "Hello there") {
      console.log("_ 100");
      process.exit(0);
    }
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
async function run(
  argv: string[],
  options: { cwd?: string; path?: string; home?: string },
) {
  await writeFile(join(folder, "calls"), "");
  const child = Bun.spawn([process.execPath, CLI, ...argv], {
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

test("new machine tools require an agent grant, including for CLI search, and Ask authorizes one waiting call", async () => {
  const { database, stop } = await startInProcess();
  const home = join(folder, "signed-in");
  const agents = join(home, ".config/agent-tools/agents");
  await mkdir(agents, { recursive: true });
  const { GET } = await import("../apps/mcp/app/api/tools/route");
  const { POST } = await import("../apps/mcp/app/api/tools/[name]/route");
  const { signedInAt } = await import("../apps/mcp/auth/caller");
  const { approve, describeRequest } = await import(
    "../apps/mcp/approvals/decide"
  );
  const { listWaiting } = await import("../apps/mcp/approvals/look");
  const { hashOf } = await import("../apps/mcp/db/hash");
  const { askForAgent, allowAgentRequest, findMachineRequest } = await import(
    "../apps/mcp/db/machine-requests"
  );
  const { countAsUnnamed } = await import("../apps/mcp/db/agents");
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
  const prCommands = [
    ["comment-on-pr", ["--message=--draft"], "--comment=--draft"],
    [
      "request-reviewers",
      ["--reviewers=octo,hub-ot"],
      "--reviewers=octo,hub-ot",
    ],
    [
      "request-team-reviewers",
      ["--teams=org/team,other"],
      "--team-reviewers=org/team,other",
    ],
    ["rerequest-review", [], "--rerequest-review"],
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
    expect(
      machineToolboxes.flatMap(({ tools }) => tools.map(({ name }) => name)),
    ).toEqual(agentMachineTools.map(({ name }) => name));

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

    for (const [command, flags, option] of prCommands) {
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
          option,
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
    }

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
  } finally {
    site.stop(true);
    await stop();
  }
}, 30_000);
