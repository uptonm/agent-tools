import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test";
import { mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { Pool } from "pg";
import { createCliReleases } from "./cli-releases";
import { codeIn, createClients, visible } from "./clients";
import { OWNER } from "./fake-clerk";
import { type LocalStack, startLocalStack } from "./local-stack";

// Starts a compiled CLI many times, which takes a busy CI machine over 5 seconds.
setDefaultTimeout(30_000);

let stack: LocalStack;
let clients: Awaited<ReturnType<typeof createClients>>;
let releases: Awaited<ReturnType<typeof createCliReleases>>;
let database: Pool;
const homes: string[] = [];

beforeAll(async () => {
  stack = await startLocalStack();
  clients = await createClients(stack);
  releases = await createCliReleases(stack);
  database = new Pool({ connectionString: stack.databaseUrl });
}, 90_000);

beforeEach(() => releases.reset());

// Each holds a CLI of 160 MB.
afterEach(async () => {
  for (const home of homes.splice(0)) await rm(home, { recursive: true });
});

afterAll(async () => {
  await database.end();
  await releases.stop();
  await stack.stop();
}, 20_000);

/** Presses the button on the Machines page. */
async function makeCommand(): Promise<string> {
  const { response } = await clients
    .createBrowser(OWNER)
    .submit("/machines", ">Make an install command<");
  const command = visible(await response.text()).match(
    /<span class="val">(curl .*?)<\/span>/,
  )?.[1];
  if (!command) throw new Error("The page shows no command.");
  return command;
}

const installCodeIn = (command: string) =>
  command.match(/AGENT_TOOLS_CODE=([0-9a-f]{40}) /)?.[1] ?? "";

/** A machine with nothing of ours on it. */
async function createNewMachine({ shell = "/bin/bash", onPath = true } = {}) {
  const home = await mkdtemp(join(stack.folder, "new-machine-"));
  homes.push(home);
  const bin = join(home, ".local/bin");
  const env = {
    ...releases.env,
    HOME: home,
    SHELL: shell,
    PATH: onPath ? `${bin}:${process.env.PATH}` : `${process.env.PATH}`,
  };
  /** Pastes a command. Approves the sign-in when it gets that far. */
  async function paste(command: string) {
    const child = Bun.spawn(["sh", "-c", command], {
      env,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    });
    let stdout = "";
    let isAnswered = false;
    for await (const chunk of child.stdout) {
      stdout += Buffer.from(chunk).toString();
      const code = codeIn(stdout);
      if (!code || isAnswered) continue;
      isAnswered = true;
      await clients.connectMachine(code);
    }
    const stderr = await new Response(child.stderr).text();
    return { stdout, stderr, exitCode: await child.exited };
  }
  return {
    home,
    paste,
    installed: () => readdir(bin).catch(() => []),
  };
}

const USED =
  "This command was used already, or it's too old. Make a new one on the Machines page.\n";

test("one command installs the CLI and signs the machine in, once", async () => {
  const machine = await createNewMachine();
  await mkdir(join(machine.home, ".claude"));
  const command = await makeCommand();
  const { stdout, stderr, exitCode } = await machine.paste(command);
  expect(stderr).toBe("");
  expect(exitCode).toBe(0);
  expect(stdout).toStartWith(
    `Downloading agent-tools v2...\nInstalled ${machine.home}/.local/bin/agent-tools.\nOpen http`,
  );
  expect(stdout).toContain("\nSigned in as ");
  expect(stdout).toEndWith("\nClaude Code can now find agent-tools.\n");
  // On the PATH, and signed in.
  const version = await machine.paste("agent-tools version");
  expect(version.stdout).toBe("v2\nThis is the newest release.\n");
  expect(await machine.installed()).toEqual(["agent-tools"]);
  // It was on the PATH already, so no file of the shell's was touched.
  expect((await readdir(machine.home)).sort()).toEqual([
    ".claude",
    ".config",
    ".local",
  ]);

  const other = await createNewMachine();
  expect(await other.paste(command)).toMatchObject({
    exitCode: 1,
    stderr: USED,
  });
  expect(await other.installed()).toEqual([]);

  // A new command on the same machine replaces the CLI, and keeps the sign-in.
  const again = await machine.paste(await makeCommand());
  expect(again.stdout).toEndWith("This machine is signed in already.\n");
  expect(await machine.installed()).toEqual(["agent-tools"]);
});

test("an expired command installs nothing, and its code goes", async () => {
  const machine = await createNewMachine();
  const command = await makeCommand();
  await database.query(
    "update install_codes set expires_at = now() - interval '1 second'",
  );
  expect(await machine.paste(command)).toMatchObject({
    exitCode: 1,
    stderr: USED,
  });
  expect(await machine.installed()).toEqual([]);
  // The next one cleans up. Only a hash was ever saved.
  const code = installCodeIn(await makeCommand());
  const { rows } = await database.query("select * from install_codes");
  expect(rows).toHaveLength(1);
  expect(JSON.stringify(rows)).not.toContain(code);
});

const ask = (fields: Record<string, string>) =>
  fetch(`${stack.app}/api/cli/install`, {
    method: "POST",
    body: new URLSearchParams(fields),
  });

test("a code gives one address, even when it's used many times at once", async () => {
  const code = installCodeIn(await makeCommand());
  const answers = await Promise.all(
    Array.from({ length: 20 }, () => ask({ code, platform: "linux-x64" })),
  );
  const good = answers.filter(({ status }) => status === 200);
  expect(good).toHaveLength(1);
  expect(await good[0]?.text()).toMatch(
    /^2\n[0-9a-f]{64}\nhttps:\/\/release-assets\.githubusercontent\.com\/[\w-]+\?sig=[\w-]+$/,
  );
  for (const answer of answers.filter((each) => each !== good[0])) {
    expect(answer.status).toBe(403);
    expect(await answer.text()).toBe(USED);
  }
});

test("a download that can't be found leaves the command as it was", async () => {
  const command = await makeCommand();
  const machine = await createNewMachine();
  stack.github.goDown(1_000);
  const failed = await machine.paste(command);
  stack.github.goDown(0);
  expect(failed.exitCode).toBe(1);
  expect(await machine.installed()).toEqual([]);

  // It still works, and still only for one of them.
  const fields = { code: installCodeIn(command), platform: "linux-x64" };
  const answers = await Promise.all([ask(fields), ask(fields), ask(fields)]);
  expect(answers.map(({ status }) => status).sort()).toEqual([200, 403, 403]);
  expect(failed.stderr).toBe(
    "GitHub returned 502. Nothing was installed, and this command still works: try it again soon.\n",
  );

  // Without a good code, GitHub isn't asked anything.
  const asked = stack.github.asked.length;
  expect(await (await ask(fields)).text()).toBe(USED);
  expect(await (await ask({ ...fields, code: "0".repeat(40) })).text()).toBe(
    USED,
  );
  expect(stack.github.asked).toHaveLength(asked);
});

test("a code opens nothing else, and a wrong one gets the same answer", async () => {
  const code = installCodeIn(await makeCommand());
  for (const [method, path] of [
    ["GET", "/api/cli/release"],
    ["POST", "/api/cli/release"],
    ["GET", "/api/tools"],
    ["POST", "/api/tools/linear_list_my_issues"],
    ["GET", "/api/machines"],
    ["POST", "/api/home-box/token"],
  ] as const) {
    const response = await fetch(stack.app + path, {
      method,
      headers: { authorization: `Bearer ${code}` },
      ...(method === "POST" && { body: '{"platform":"linux-x64"}' }),
    });
    expect(response.status).toBe(401);
  }
  for (const wrong of [
    { code: "0".repeat(40), platform: "linux-x64" },
    { code: "' or 1=1", platform: "linux-x64" },
    { code, platform: "../SHA256SUMS" },
    { platform: "linux-x64" },
  ]) {
    const response = await ask(wrong as Record<string, string>);
    expect(response.status).toBe(403);
    expect(await response.text()).toBe(USED);
  }
  // None of that used it up.
  expect((await ask({ code, platform: "linux-x64" })).status).toBe(200);
});

test("only the owner can make a command", async () => {
  const owner = clients.createBrowser(OWNER);
  const { body } = await owner.submit("/machines", ">Make an install command<");
  await database.query("delete from install_codes");
  for (const user of ["user_stranger", undefined]) {
    const response = await clients
      .createBrowser(user)
      .open("/machines", { method: "POST", body });
    expect(await response.text()).not.toContain("AGENT_TOOLS_CODE");
  }
  const { rows } = await database.query("select * from install_codes");
  expect(rows).toEqual([]);
});

test("a broken download installs nothing, and leaves an old CLI alone", async () => {
  const machine = await createNewMachine();
  await mkdir(join(machine.home, ".local/bin"), { recursive: true });
  const old = join(machine.home, ".local/bin/agent-tools");
  await Bun.write(old, "old");

  releases.storage.state.download = "stops";
  const stopped = await machine.paste(await makeCommand());
  expect(stopped.exitCode).toBe(1);
  expect(stopped.stderr).toEndWith(
    "The download stopped, so nothing was installed. Make a new command on the Machines page.\n",
  );
  // Not even curl's own message has the address.
  expect(stopped.stderr).not.toContain("sig=");

  releases.storage.state.download = "works";
  await releases.publish("v2", releases.v2, `sha256:${"0".repeat(64)}`);
  expect((await machine.paste(await makeCommand())).stderr).toStartWith(
    "The download doesn't match its checksum, so nothing was installed.",
  );
  await releases.publish("v3", releases.v2);
  expect((await machine.paste(await makeCommand())).stderr).toBe(
    "agent-tools v3 doesn't start on this machine, so nothing was installed.\n",
  );
  expect(await machine.installed()).toEqual(["agent-tools"]);
  expect(await readFile(old, "utf8")).toBe("old");
});

test("nobody else on the machine can read the code or the address", async () => {
  const machine = await createNewMachine();
  const command = await makeCommand();
  const code = installCodeIn(command);
  let isDone = false;
  const seen: string[] = [];
  const watch = (async () => {
    while (!isDone) {
      const { stdout } = Bun.spawn(["ps", "-eo", "args"], { stdout: "pipe" });
      for (const line of (await new Response(stdout).text()).split("\n")) {
        // Our own `sh -c`. A person's shell isn't started with the command.
        if (!line.startsWith("sh -c")) seen.push(line);
      }
    }
  })();
  await machine.paste(command);
  isDone = true;
  await watch;
  const signature = releases.storage.state.asked[0]?.split("sig=")[1] ?? "";
  expect(signature).not.toBe("");
  // Only yes or no: a failed test mustn't print what else runs on a machine.
  const isSeen = (text: string) => seen.some((line) => line.includes(text));
  expect(isSeen("curl -fsS --speed-limit")).toBe(true);
  expect(isSeen(code)).toBe(false);
  expect(isSeen(signature)).toBe(false);
});

test.each([
  ["/bin/zsh", ".zshrc", 'export PATH="$HOME/.local/bin:$PATH"'],
  ["/bin/bash", ".bashrc", 'export PATH="$HOME/.local/bin:$PATH"'],
  [
    "/usr/bin/fish",
    ".config/fish/config.fish",
    'fish_add_path "$HOME/.local/bin"',
  ],
])(
  "%s finds it when the folder isn't on the PATH",
  async (shell, file, line) => {
    const machine = await createNewMachine({ shell, onPath: false });
    const { stdout } = await machine.paste(await makeCommand());
    expect(stdout).toContain(
      `Added ${machine.home}/.local/bin to your PATH in ${machine.home}/${file}. Open a new terminal to use agent-tools.\n`,
    );
    await machine.paste(await makeCommand());
    // Once, however often it's installed.
    expect(await readFile(join(machine.home, file), "utf8")).toBe(
      `\n# For agent-tools\n${line}\n`,
    );
  },
  20_000,
);
