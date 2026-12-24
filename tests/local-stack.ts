import { randomBytes } from "node:crypto";
import { rmSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { startFakeClerk } from "./fake-clerk";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";
import { FAKE_KEY } from "./fake-linear";

const REPO = join(import.meta.dir, "..");
const HOSTED_APP = join(REPO, "apps/mcp");
/** Every service the tools talk to. Each has a tests/fake-<name>.ts. */
const FAKES = ["linear", "vercel", "discord", "spotify", "google", "github"];

export async function freePort(): Promise<number> {
  const server = createServer().listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();
  await new Promise((resolve) => server.close(resolve));
  if (address === null || typeof address === "string") throw new Error("port");
  return address.port;
}

async function startPostgres(folder: string) {
  const port = await freePort();
  const password = randomBytes(8).toString("hex");
  const postgres = new EmbeddedPostgres({
    databaseDir: join(folder, "postgres"),
    port,
    user: "postgres",
    password,
    persistent: false,
    // Bun skips the install script that would do this.
    autoRehydrateSymlinks: true,
    onLog: () => {},
  });
  await postgres.initialise();
  await postgres.start();
  await postgres.createDatabase("agent_tools");
  const url = `postgres://postgres:${password}@127.0.0.1:${port}/agent_tools`;
  return { url, stop: () => postgres.stop() };
}

async function runInApp(command: string[], env: Record<string, string>) {
  const child = Bun.spawn(command, {
    cwd: HOSTED_APP,
    env: { ...process.env, ...env },
    stdout: "pipe",
    stderr: "pipe",
  });
  const output = await new Response(child.stdout).text();
  if ((await child.exited) !== 0) {
    throw new Error(`${output}\n${await new Response(child.stderr).text()}`);
  }
}

export type LocalStack = Awaited<ReturnType<typeof startLocalStack>>;

/**
 * The production build of the hosted app on a real Postgres. Only Clerk and the
 * services the tools talk to are fakes.
 */
export async function startLocalStack() {
  const folder = await mkdtemp(join(tmpdir(), "agent-tools-"));
  const clerk = startFakeClerk(folder);
  const github = startFakeGithub();
  const postgres = await startPostgres(folder);
  const port = await freePort();
  // Not 127.0.0.1: Next rewrites that to localhost and then can't find itself.
  const app = `http://localhost:${port}`;
  const env = {
    ...clerk.env,
    DATABASE_URL: postgres.url,
    DATABASE_URL_UNPOOLED: postgres.url,
    KEY_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  };
  await runInApp(["bun", "run", "db:migrate"], env);
  await runInApp(["bun", "run", "build"], env);
  const server = Bun.spawn(
    ["node", "node_modules/next/dist/bin/next", "start", "-H", "localhost"],
    {
      cwd: HOSTED_APP,
      env: {
        ...process.env,
        ...env,
        PORT: String(port),
        FAKE_GITHUB_URL: github.url,
        NODE_OPTIONS: FAKES.map(
          (name) => `--import=${join(REPO, `tests/fake-${name}.ts`)}`,
        ).join(" "),
      },
      stdout: "ignore",
      stderr: "inherit",
    },
  );
  // For ctrl-c, when Postgres stops itself and ends this process.
  process.once("exit", () => {
    server.kill();
    rmSync(folder, { recursive: true, force: true });
  });
  while (!(await fetch(`${app}/api/cli/sign-in`).catch(() => undefined))) {
    if (server.exitCode !== null) throw new Error("The hosted app stopped.");
    await Bun.sleep(50);
  }

  return {
    app,
    clerk,
    github,
    /** The hosted app's settings, for running its scripts. */
    env,
    databaseUrl: postgres.url,
    /** For temporary files. Deleted on stop. */
    folder,
    async stop() {
      server.kill();
      await server.exited;
      await Promise.all([postgres.stop(), clerk.stop(), github.stop()]);
      rmSync(folder, { recursive: true });
    },
  };
}

if (import.meta.main) {
  const { app, clerk, databaseUrl, folder, github } = await startLocalStack();
  const { app: githubApp, pem } = github.register({ permissions: PERMISSIONS });
  githubApp.isInstalled = true;
  const keyFile = join(folder, "github.pem");
  await Bun.write(keyFile, pem);
  console.log(`Hosted app  ${app}
Database    ${databaseUrl}
Linear key  ${FAKE_KEY}
GitHub App  ID ${githubApp.id}, with its key in ${keyFile}
Sign in     NODE_EXTRA_CA_CERTS=${clerk.certificate} dist/agent-tools login --app ${app}

Clerk and the services behind the tools are fakes. Stop with ctrl-c.
"Create the App on GitHub" does open the real GitHub, so leave that button alone.`);
}
