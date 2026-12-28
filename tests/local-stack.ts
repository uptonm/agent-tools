import { randomBytes } from "node:crypto";
import { existsSync, rmSync } from "node:fs";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "pg";
import { APP_HOST, startFakeClerk } from "./fake-clerk";
import { type Clock, clockSettings, databaseWithClock } from "./fake-clock";
import {
  CLOUDFLARE_CLIENT,
  startFakeCloudflareApi,
} from "./fake-cloudflare-server";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";
import { LINEAR_APP } from "./fake-linear-sign-in";
import { startFakePush } from "./fake-push-server";
import { serveFakeT3Code } from "./fake-t3-code";
import { freePort, startPostgres } from "./postgres";

const REPO = join(import.meta.dir, "..");
/** Every service the tools talk to, and the push services. Each has a tests/fake-<name>.ts. */
const FAKES = [
  "linear",
  "clerk-development",
  "vercel",
  "discord",
  "spotify",
  "google",
  "github",
  "cloudflare-api",
  "push",
  "t3-code-route",
];

async function run(
  cwd: string,
  command: string[],
  env: Record<string, string>,
) {
  const started = performance.now();
  const child = Bun.spawn(command, {
    cwd,
    env: { ...process.env, ...env },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [output, errors, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (exitCode !== 0) throw new Error(`${output}\n${errors}`);
  if (process.env.CI) {
    const seconds = ((performance.now() - started) / 1_000).toFixed(2);
    console.log(`Hosted fixture: ${command.join(" ")} took ${seconds}s`);
  }
}

/** The values of each service's app, by service. */
export type ServiceApps = Record<string, Record<string, string>>;

/** As they're named in the Vercel project: `LINEAR_CLIENT_ID`. */
export const toSettings = (apps: ServiceApps): Record<string, string> =>
  Object.fromEntries(
    Object.entries(apps).flatMap(([service, app]) =>
      Object.entries(app).map(([field, value]) => [
        `${service}_${field.replace(/[A-Z]/g, "_$&")}`.toUpperCase(),
        value,
      ]),
    ),
  );

/** Has every request to a service go to its fake instead. */
const FAKE_SERVICES = FAKES.map((name) => join(REPO, `tests/fake-${name}.ts`));

interface StackOptions
  extends Omit<NonNullable<Parameters<typeof startFakeClerk>[1]>, "port"> {
  /** Another version of this repo, to run its app. The fakes are always the ones here. */
  repo?: string;
  /** For the app and its database. */
  clock?: Clock;
}

export type LocalStack = Awaited<ReturnType<typeof startLocalStack>>;

/**
 * The production build of the hosted app on a real Postgres. Only Clerk and the
 * services the tools talk to are fakes. It only has the services whose `apps`
 * it gets.
 */
export async function startLocalStack(
  apps: ServiceApps = {},
  { repo = REPO, clock, ...options }: StackOptions = {},
) {
  const hostedApp = join(repo, "apps/mcp");
  const runInApp = (command: string[], env: Record<string, string>) =>
    run(hostedApp, command, env);
  // CI creates a fresh directory for this checkout and runs files in sequence.
  // Clerk's public address is compiled into the app. The Clerk switch tests
  // and builds of other checkouts use their own addresses and fresh builds.
  const buildFolder = process.env.CI_HOSTED_BUILD_DIR;
  const sharedBuild =
    buildFolder && repo === REPO && !clock && !options.isDevelopment
      ? join(buildFolder, "next")
      : undefined;
  // An older version has it somewhere else.
  const checkApps =
    ["connect/check-apps.ts", "check-apps.ts"].find((file) =>
      existsSync(join(hostedApp, file)),
    ) ?? "";
  const folder = await mkdtemp(join(tmpdir(), "agent-tools-"));
  let clerk = startFakeClerk(folder, {
    ...options,
    ...(sharedBuild && { port: 17051 }),
  });
  const github = startFakeGithub();
  const cloudflare = startFakeCloudflareApi();
  const push = startFakePush();
  const t3Code = serveFakeT3Code();
  const postgres = await startPostgres(folder);
  if (clock) {
    const database = new Client({ connectionString: postgres.url });
    await database.connect();
    await database.query(databaseWithClock("agent_tools", clock));
    await database.end();
  }
  const port = await freePort();
  // Not 127.0.0.1: Next rewrites that to localhost and then can't find itself.
  const app = `http://localhost:${port}`;
  const env = {
    ...clerk.env,
    DATABASE_URL: postgres.url,
    DATABASE_URL_UNPOOLED: postgres.url,
    KEY_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    VERCEL_PROJECT_PRODUCTION_URL: APP_HOST,
  };
  await runInApp(["bun", "run", "db:migrate"], env);
  const next = join(hostedApp, ".next");
  if (sharedBuild && existsSync(sharedBuild)) {
    // Next can write response caches while serving. Each fixture starts from
    // the pristine build and has its own server, fakes and migrated database.
    await rm(next, { recursive: true, force: true });
    await cp(sharedBuild, next, { recursive: true });
    console.log("Hosted fixture: restored this shard's build");
  } else {
    await runInApp(["bun", "run", "build"], env);
    if (sharedBuild) {
      const cache = join(next, "cache");
      await cp(next, sharedBuild, {
        recursive: true,
        filter: (path) => path !== cache,
      });
    }
  }
  const fakes = {
    FAKE_GITHUB_URL: github.url,
    FAKE_CLOUDFLARE_URL: cloudflare.url,
    FAKE_PUSH_URL: push.url,
    FAKE_T3_CODE_URL: t3Code.url,
    ...(clock && clockSettings(clock)),
  };
  const preloads = [join(REPO, "tests/fake-clock.ts"), ...FAKE_SERVICES];

  let log = "";
  async function read(stream: ReadableStream<Uint8Array>, isShown: boolean) {
    for await (const chunk of stream) {
      log += Buffer.from(chunk).toString();
      if (isShown) process.stderr.write(chunk);
    }
  }

  /** What the server in use was started with. */
  let inUse: Record<string, string | undefined> = {};

  async function startServer(settings: Record<string, string | undefined>) {
    inUse = settings;
    const child = Bun.spawn(
      ["node", "node_modules/next/dist/bin/next", "start", "-H", "localhost"],
      {
        cwd: hostedApp,
        env: {
          ...process.env,
          ...env,
          ...fakes,
          ...settings,
          PORT: String(port),
          NODE_OPTIONS: preloads.map((path) => `--import=${path}`).join(" "),
        },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    void read(child.stdout, false);
    void read(child.stderr, true);
    while (!(await fetch(`${app}/api/cli/sign-in`).catch(() => undefined))) {
      if (child.exitCode !== null) throw new Error("The hosted app stopped.");
      await Bun.sleep(50);
    }
    return child;
  }

  let server = await startServer(toSettings(apps));

  /**
   * Makes room for another one. A page that a test didn't read to its end keeps
   * the server for 4 seconds. Only `stop` leaves it all the time it wants, as a
   * real deploy does.
   */
  async function endServer() {
    server.kill();
    const timer = setTimeout(() => server.kill("SIGKILL"), 1_000);
    await server.exited;
    clearTimeout(timer);
  }

  // For ctrl-c, when Postgres stops itself and ends this process.
  process.once("exit", () => {
    server.kill();
    rmSync(folder, { recursive: true, force: true });
  });

  return {
    app,
    /** The one in use. */
    get clerk() {
      return clerk;
    },
    github,
    cloudflare,
    push,
    t3Code,
    /** The hosted app's settings, for running its scripts. */
    env,
    databaseUrl: postgres.url,
    /** Everything the hosted app printed. */
    log: () => log,
    /** For temporary files. Deleted on stop. */
    folder,
    /** Stops the hosted app without a chance to finish anything, and starts it again. */
    async crash() {
      server.kill("SIGKILL");
      await server.exited;
      server = await startServer(toSettings(apps));
    },
    /** What a deploy with other settings does: the app starts again with only these services. */
    async deploy(apps: ServiceApps) {
      await endServer();
      server = await startServer(toSettings(apps));
    },
    /**
     * What a deploy with the keys of another instance of Clerk does. The keys
     * are part of the build, so it builds again. Settings that the other
     * instance doesn't have stay as they were.
     */
    async switchClerk(other: typeof clerk) {
      await endServer();
      clerk = other;
      Object.assign(env, other.env);
      await runInApp(["bun", "run", "build"], env);
      server = await startServer(toSettings(apps));
    },
    /** What changing some settings and deploying again does. Undefined removes one. */
    async changeSettings(settings: Record<string, string | undefined>) {
      await endServer();
      server = await startServer({ ...toSettings(apps), ...settings });
    },
    /**
     * What `clock` does on a day when the daily jobs haven't run yet, with the
     * settings of the server in use. Its own look at `/api/clock` only runs
     * them once a day.
     */
    async runDailyJobs() {
      const preloads = FAKE_SERVICES.map((path) => `--preload=${path}`);
      const script = join(REPO, "tests/run-daily-jobs.ts");
      await runInApp(["bun", ...preloads, script], {
        ...env,
        ...fakes,
        ...Object.fromEntries(
          Object.entries(inUse).flatMap(([name, value]) =>
            value === undefined ? [] : [[name, value]],
          ),
        ),
      });
    },
    /** The check that a deploy runs first, with these settings. */
    /** With an `answer`, that's what every service says to it. */
    async checkApps(
      settings: Record<string, string>,
      answer?: { status: number; body: string },
    ) {
      const paths = answer
        ? [join(REPO, "tests/fake-answer.ts")]
        : FAKE_SERVICES;
      const preloads = paths.map((path) => `--preload=${path}`);
      const child = Bun.spawn(["bun", ...preloads, checkApps], {
        cwd: hostedApp,
        env: {
          PATH: process.env.PATH,
          ...fakes,
          FAKE_ANSWER: JSON.stringify(answer),
          ...settings,
        },
        stdout: "pipe",
        stderr: "pipe",
      });
      const [stdout, stderr] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ]);
      return { exitCode: await child.exited, stdout, stderr };
    },
    async stop() {
      server.kill();
      await server.exited;
      await Promise.all(
        [postgres, clerk, github, cloudflare, push, t3Code].map((each) =>
          each.stop(),
        ),
      );
      rmSync(folder, { recursive: true });
    },
  };
}

if (import.meta.main) {
  const { app, clerk, databaseUrl, deploy, github } = await startLocalStack();
  const { app: githubApp, pem } = github.register({ permissions: PERMISSIONS });
  githubApp.isInstalled = true;
  await deploy({
    linear: LINEAR_APP,
    github: { appId: String(githubApp.id), privateKey: pem },
    cloudflare: CLOUDFLARE_CLIENT,
  });
  console.log(`Hosted app  ${app}
Database    ${databaseUrl}
Sign in     NODE_EXTRA_CA_CERTS=${clerk.certificate} dist/agent-tools login --app ${app}

Clerk and the services behind the tools are fakes. Stop with ctrl-c.
"Connect Linear" and "Connect Cloudflare" do open the real ones, so leave those buttons alone.`);
}
