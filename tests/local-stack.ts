import { randomBytes } from "node:crypto";
import { rmSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startFakeClerk } from "./fake-clerk";
import { startFakeCloudflareApi } from "./fake-cloudflare-server";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";
import { LINEAR_APP } from "./fake-linear-sign-in";
import { freePort, startPostgres } from "./postgres";

const REPO = join(import.meta.dir, "..");
const HOSTED_APP = join(REPO, "apps/mcp");
/** Every service the tools talk to. Each has a tests/fake-<name>.ts. */
const FAKES = [
  "linear",
  "vercel",
  "discord",
  "spotify",
  "google",
  "github",
  "cloudflare-api",
];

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
  const cloudflare = startFakeCloudflareApi();
  const postgres = await startPostgres(folder);
  const port = await freePort();
  // Not 127.0.0.1: Next rewrites that to localhost and then can't find itself.
  const app = `http://localhost:${port}`;
  const env = {
    ...clerk.env,
    DATABASE_URL: postgres.url,
    DATABASE_URL_UNPOOLED: postgres.url,
    KEY_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    // A name in one of the fake Cloudflare's zones.
    VERCEL_PROJECT_PRODUCTION_URL: "tools.example.com",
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
        FAKE_CLOUDFLARE_URL: cloudflare.url,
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
    cloudflare,
    /** The hosted app's settings, for running its scripts. */
    env,
    databaseUrl: postgres.url,
    /** For temporary files. Deleted on stop. */
    folder,
    async stop() {
      server.kill();
      await server.exited;
      await Promise.all(
        [postgres, clerk, github, cloudflare].map((each) => each.stop()),
      );
      rmSync(folder, { recursive: true });
    },
  };
}

if (import.meta.main) {
  const { app, clerk, cloudflare, databaseUrl, folder, github } =
    await startLocalStack();
  const { app: githubApp, pem } = github.register({ permissions: PERMISSIONS });
  githubApp.isInstalled = true;
  const keyFile = join(folder, "github.pem");
  await Bun.write(keyFile, pem);
  console.log(`Hosted app  ${app}
Database    ${databaseUrl}
Linear app  client ID ${LINEAR_APP.clientId}, secret ${LINEAR_APP.clientSecret}
GitHub App  ID ${githubApp.id}, with its key in ${keyFile}
Cloudflare  client ID ${cloudflare.app.clientId}, secret ${cloudflare.app.clientSecret}
Sign in     NODE_EXTRA_CA_CERTS=${clerk.certificate} dist/agent-tools login --app ${app}

Clerk and the services behind the tools are fakes. Stop with ctrl-c.
"Create the App on GitHub", "Connect Linear" and "Connect Cloudflare" do open the real ones, so leave those buttons alone.`);
}
