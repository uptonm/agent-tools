import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCli } from "./cli-binary";

let app: Bun.Server<undefined>;
let folder: string;
let login: string;
let saved: string;
let requests = 0;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "agent-tools-help-"));
  app = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch() {
      requests += 1;
      return new Response("Unexpected request", { status: 500 });
    },
  });
  await mkdir(join(folder, ".claude"));
  await mkdir(join(folder, ".config/agent-tools"), { recursive: true });
  login = join(folder, ".config/agent-tools/login.json");
  saved = JSON.stringify({ app: app.url.origin, token: "fixture-token" });
  await Bun.write(login, saved, { mode: 0o600 });
  await buildCli(join(folder, "agent-tools"));
}, 30_000);

afterAll(async () => {
  await app?.stop(true);
  if (folder) await rm(folder, { recursive: true });
});

async function run(...words: string[]) {
  const child = Bun.spawn([join(folder, "agent-tools"), ...words], {
    cwd: folder,
    env: { HOME: folder, PATH: process.env.PATH },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const timeout = setTimeout(() => child.kill(), 3000);
  try {
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    return { stdout, stderr, exitCode };
  } finally {
    clearTimeout(timeout);
  }
}

async function stayedIdle() {
  expect(requests).toBe(0);
  expect(await readFile(login, "utf8")).toBe(saved);
  expect(await readdir(join(folder, ".claude"))).toEqual([]);
  expect(await readdir(join(folder, ".config/agent-tools"))).toEqual([
    "login.json",
  ]);
}

const examples: [string, string[], string][] = [
  ["upgrade", [], "Replace this CLI"],
  ["version", [], "newer one"],
  ["--version", [], "newer one"],
  ["login", [], "--app"],
  ["agent", [], "add <name>"],
  ["agent", ["add", "fixture"], "--no-settings"],
  ["who", [], "a call from here"],
  ["answer", [], "<request>"],
  ["serve", [], "--port"],
  ["home-connection", [], "uninstall"],
  ["home-connection", ["install"], "--dry-run"],
  ["home-connection", ["as-root"], "Usage: agent-tools home-connection"],
  ["home-connection", ["as-service"], "Usage: agent-tools home-connection"],
  ["completion", [], "bash|zsh|fish"],
  ["completion", ["bash"], "bash|zsh|fish"],
  ["skill", [], "--update"],
  ["status", [], "saved keys"],
  ["find-tools", [], "<words>"],
  ["call-tool", [], "--input"],
];

for (const [command, args, words] of examples) {
  test(`${[command, ...args].join(" ")} --help prints usage before doing anything`, async () => {
    const result = await run(command, ...args, "--help");
    expect(result).toMatchObject({
      stdout: expect.stringContaining(words),
      stderr: "",
      exitCode: 0,
    });
    expect(result.stdout).toStartWith(
      `Usage: agent-tools ${command === "--version" ? "version" : command}`,
    );
    await stayedIdle();
  });
}

for (const args of [
  ["upgrade"],
  ["version"],
  ["--version"],
  ["who"],
  ["status"],
  ["completion", "bash"],
]) {
  test(`${args.join(" ")} refuses an unknown flag before doing anything`, async () => {
    expect(await run(...args, "--made-up")).toMatchObject({
      stdout: "",
      stderr: expect.stringContaining(
        "invalid_input: Unknown option '--made-up'",
      ),
      exitCode: 1,
    });
    await stayedIdle();
  });
}
