import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
} from "bun:test";
import { createHash } from "node:crypto";
import {
  chmod,
  link as hardLink,
  mkdir,
  mkdtemp,
  readdir,
  readlink,
  rm,
  stat,
  symlink,
} from "node:fs/promises";
import { connect } from "node:net";
import { join } from "node:path";
import { buildCli, startServe } from "./cli-binary";
import { createClients } from "./clients";
import { OWNER } from "./fake-clerk";
import { PERMISSIONS } from "./fake-github-server";
import { startFakeReleaseStorage } from "./fake-release-storage";
import { type LocalStack, startLocalStack } from "./local-stack";

let stack: LocalStack;
let clients: Awaited<ReturnType<typeof createClients>>;
let storage: Awaited<ReturnType<typeof startFakeReleaseStorage>>;
let githubApp: ReturnType<LocalStack["github"]["register"]>["app"];
let v1: string;
let v2: string;
const folders: string[] = [];

const FILE = `agent-tools-${process.platform}-${process.arch}`;
const digestOf = async (path: string) =>
  `sha256:${createHash("sha256")
    .update(await Bun.file(path).bytes())
    .digest("hex")}`;

async function publish(tag: string, path: string, digest?: string) {
  const file = {
    name: FILE,
    digest: digest ?? (await digestOf(path)),
    sign: () => storage.sign(path),
  };
  stack.github.publishCli({ tag, files: [file] });
}

beforeAll(async () => {
  stack = await startLocalStack();
  clients = await createClients(stack);
  storage = await startFakeReleaseStorage({
    key: join(stack.folder, "key.pem"),
    cert: stack.clerk.certificate,
  });
  [v1, v2] = [join(stack.folder, "v1"), join(stack.folder, "v2")];
  await buildCli(v1, undefined, 1);
  await buildCli(v2, undefined, 2);
  await chmod(v1, 0o750);
  const { app, pem } = stack.github.register({ permissions: PERMISSIONS });
  githubApp = app;
  githubApp.isInstalled = true;
  await clients.saveGithubApp(clients.createBrowser(OWNER), {
    appId: String(app.id),
    privateKey: pem,
  });
}, 90_000);

beforeEach(async () => {
  storage.state.download = "works";
  storage.state.asked = [];
  await publish("v2", v2);
});

afterEach(async () => {
  for (const folder of folders.splice(0)) await rm(folder, { recursive: true });
});

afterAll(async () => {
  await storage.stop();
  await stack.stop();
}, 20_000);

/** A machine with v1 in a folder of its own, reached through a link. */
async function installV1({ isSignedIn = true } = {}) {
  const folder = await mkdtemp(join(stack.folder, "bin-"));
  const real = join(folder, "real");
  await mkdir(real);
  const file = join(real, "agent-tools-file");
  // Not a copy: the CLI is 160 MB, and /tmp may be small.
  await hardLink(v1, file);
  folders.push(folder);
  const link = join(folder, "agent-tools");
  await symlink(file, link);
  const options = {
    cli: link,
    env: {
      HTTPS_PROXY: storage.proxy,
      NO_PROXY: "127.0.0.1,localhost",
      NODE_EXTRA_CA_CERTS: stack.clerk.certificate,
    },
  };
  const machine = isSignedIn
    ? await clients.createSignedInMachine(options)
    : await clients.createMachine(options);
  return {
    machine,
    file,
    real,
    env: options.env,
    /** Nothing else is in the folder, and the CLI still runs. */
    async expectRelease(name: string) {
      const { stdout, exitCode } = await machine.run("version");
      expect(stdout.split("\n")[0]).toBe(name);
      expect(exitCode).toBe(0);
      expect(await readdir(real)).toEqual(["agent-tools-file"]);
      expect(await readlink(link)).toBe(file);
      expect((await stat(file)).mode & 0o777).toBe(0o750);
    },
  };
}

test("upgrade replaces the file behind a link, and then there's nothing to do", async () => {
  const { machine, expectRelease } = await installV1();
  expect((await machine.run("version")).stdout).toBe(
    "v1\nv2 is out. Run: agent-tools upgrade\n",
  );
  expect(await machine.run("upgrade")).toEqual({
    exitCode: 0,
    stdout: "Downloading v2...\nUpgraded from v1 to v2.\n",
    stderr: "",
  });
  await expectRelease("v2");
  expect((await machine.run("version")).stdout).toBe(
    "v2\nThis is the newest release.\n",
  );
  expect((await machine.run("upgrade")).stdout).toBe(
    "Already up to date: v2.\n",
  );
  // An old answer never takes it back.
  await publish("v1", v1);
  expect((await machine.run("upgrade")).stdout).toBe(
    "Already up to date: v2.\n",
  );
  expect(storage.state.asked).toHaveLength(1);
});

const NOTHING_CHANGED = "so nothing was changed. Try again.\n";

test("a wrong checksum changes nothing", async () => {
  const { machine, expectRelease } = await installV1();
  await publish("v2", v2, `sha256:${"0".repeat(64)}`);
  expect(await machine.run("upgrade")).toMatchObject({
    exitCode: 1,
    stderr: `upstream: The download doesn't match its checksum, ${NOTHING_CHANGED}`,
  });
  await expectRelease("v1");
});

test("a download that stops halfway changes nothing", async () => {
  const { machine, expectRelease } = await installV1();
  storage.state.download = "stops";
  expect(await machine.run("upgrade")).toMatchObject({
    exitCode: 1,
    stderr: `upstream: The download stopped before it was complete, ${NOTHING_CHANGED}`,
  });
  await expectRelease("v1");
});

test("ctrl-c halfway changes nothing and cleans up", async () => {
  const { machine, real, expectRelease } = await installV1();
  storage.state.download = "stalls";
  const child = machine.start(["upgrade"]);
  while ((await readdir(real)).length < 2) await Bun.sleep(20);
  child.kill("SIGINT");
  expect(await child.exited).toBe(1);
  await expectRelease("v1");
});

test("a file that isn't the release it should be is not installed", async () => {
  const { machine, expectRelease } = await installV1();
  await publish("v3", v2);
  expect((await machine.run("upgrade")).stderr).toBe(
    "internal: v3 doesn't start on this machine, so nothing was changed.\n",
  );
  await expectRelease("v1");
});

test("a folder that isn't writable gets the command to run, and no download", async () => {
  const { machine, real, env, expectRelease } = await installV1();
  await chmod(real, 0o555);
  const { stderr, exitCode } = await machine.run("upgrade");
  expect(exitCode).toBe(1);
  expect(stderr).toContain(`You can't write to ${real}, so nothing was`);
  // The printed command works. `env` alone here, because tests have no sudo.
  const command = stderr.split("\n")[1] ?? "";
  expect(command).toStartWith(`sudo env HOME='${machine.home}' '`);
  expect(storage.state.asked).toEqual([]);
  await expectRelease("v1");
  await chmod(real, 0o755);
  const again = Bun.spawn(["sh", "-c", command.replace("sudo ", "")], {
    env: { PATH: process.env.PATH, ...env },
  });
  expect(await again.exited).toBe(0);
  await expectRelease("v2");
  // Run by root, it must leave nothing of root's in the folder of the login.
  expect(await readdir(machine.home, { recursive: true })).toEqual([
    ".config",
    ".config/agent-tools",
    ".config/agent-tools/login.json",
  ]);
});

test("a signed-out or revoked machine gets no address", async () => {
  const signedOut = await installV1({ isSignedIn: false });
  const stderr =
    "signed_out: This machine is signed out. Run: agent-tools login\n";
  expect(await signedOut.machine.run("upgrade")).toMatchObject({
    exitCode: 1,
    stderr,
  });
  expect(await signedOut.machine.run("version")).toEqual({
    exitCode: 0,
    stdout: "v1\nSign in to see if there's a newer one: agent-tools login\n",
    stderr: "",
  });

  const revoked = await installV1();
  const token = await revoked.machine.token();
  await clients.createBrowser(OWNER).submit("/machines", ">Revoke<");
  expect(await revoked.machine.run("upgrade")).toMatchObject({
    exitCode: 1,
    stderr,
  });
  for (const headers of [{}, { authorization: `Bearer ${token}` }]) {
    for (const method of ["GET", "POST"]) {
      const response = await fetch(`${stack.app}/api/cli/release`, {
        method,
        headers: headers as Record<string, string>,
        ...(method === "POST" && { body: '{"platform":"linux-x64"}' }),
      });
      expect(response.status).toBe(401);
      expect(await response.text()).toBe("Signed out");
    }
  }
  expect(storage.state.asked).toEqual([]);
});

test("a caller chooses a platform and nothing else, and sees no credential", async () => {
  const { machine } = await installV1();
  const authorization = `Bearer ${await machine.token()}`;
  const ask = (body: unknown) =>
    fetch(`${stack.app}/api/cli/release`, {
      method: "POST",
      headers: { authorization },
      body: JSON.stringify(body),
    });
  for (const platform of ["../SHA256SUMS", "windows-x64", "", undefined]) {
    expect((await ask({ platform })).status).toBe(400);
  }
  const answer = await (await ask({ platform: "linux-x64", tag: "v1" })).json();
  expect(answer).toEqual({
    ok: true,
    output: {
      release: 2,
      url: expect.stringMatching(
        /^https:\/\/release-assets\.githubusercontent\.com\/[\w-]+\?sig=[\w-]+$/,
      ),
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    },
  });
  expect(JSON.stringify(answer)).not.toContain("ghs_");
});

test("it says why when the server can't get at the releases", async () => {
  const { machine, expectRelease } = await installV1();
  const why = async () => (await machine.run("upgrade")).stderr;

  githubApp.isInstalled = false;
  expect(await why()).toBe(
    "missing_key: The server's GitHub App can't read uptonm/agent-tools. The owner adds that repo to the App at https://github.com/settings/installations.\n",
  );
  githubApp.isInstalled = true;

  githubApp.permissions = { metadata: "read" };
  expect(await why()).toStartWith(
    "unauthorized: The GitHub App is missing a permission: Contents (read).",
  );
  githubApp.permissions = PERMISSIONS;

  // Somewhere that isn't GitHub's storage.
  const file = { name: FILE, digest: await digestOf(v2) };
  const sign = () => "https://example.com/agent-tools?sig=SECRET";
  stack.github.publishCli({ tag: "v2", files: [{ ...file, sign }] });
  const refused = await why();
  expect(refused).toStartWith("upstream: GitHub didn't say where ");
  expect(refused).not.toContain("SECRET");
  stack.github.publishCli(undefined);
  expect(await why()).toBe(
    "not_found: GitHub has no release of uptonm/agent-tools, or the App can't see it.\n",
  );
  await publish("v2", v2);
  await expectRelease("v1");
});

test("serve finishes its calls and ends after an upgrade, if systemd runs it", async () => {
  const { machine, file } = await installV1();
  const underSystemd = join(stack.folder, "under-systemd");
  await Bun.write(
    underSystemd,
    `#!/bin/sh\nSYSTEMD_EXEC_PID=$$ exec ${file} "$@"\n`,
  );
  await chmod(underSystemd, 0o755);
  const [box, byHand] = await Promise.all([
    startServe(underSystemd, { home: machine.home }),
    startServe(file, { home: machine.home }),
  ]);

  // A request that is still arriving when the file is replaced.
  const slow = connect(box.port, "127.0.0.1");
  slow.write(
    "POST /v1/ask HTTP/1.1\r\nhost: box\r\ncontent-length: 4\r\n\r\nab",
  );
  let answer = "";
  slow.on("data", (chunk) => {
    answer += chunk;
  });

  expect((await machine.run("upgrade")).exitCode).toBe(0);
  await box.waitFor("This CLI was replaced. Restarting.");
  await Bun.sleep(200);
  expect(answer).toBe("");
  slow.write("cd");
  expect(await box.exited).toBe(0);
  expect(answer).toContain('{"refused":"token"}');

  await byHand.waitFor("Restart agent-tools serve to use it.");
  const stillThere = await fetch(`http://127.0.0.1:${byHand.port}/v1/ask`, {
    method: "POST",
    body: "x",
  });
  expect(stillThere.status).toBe(401);
  await byHand.stop();
}, 40_000);
