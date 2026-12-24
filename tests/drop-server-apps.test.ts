import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { seal } from "@agent-tools/internal";
import { Client } from "pg";
import { startPostgres } from "./postgres";

/** Goes together with apps/mcp/db/compare-github-app.ts, after the deploy that drops the table. */

const HOSTED_APP = join(import.meta.dir, "../apps/mcp");
const MIGRATIONS = join(HOSTED_APP, "db/migrations");

const createKey = () =>
  generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs1", format: "pem" },
  }).privateKey;
const [KEY, OTHER_KEY] = [createKey(), createKey()];
const encryptionKey = randomBytes(32);

let folder: string;
let postgres: Awaited<ReturnType<typeof startPostgres>>;
let database: Client;
let env: Record<string, string | undefined>;

async function run(script: string, settings = {}) {
  const child = Bun.spawn([process.execPath, script], {
    cwd: HOSTED_APP,
    env: { ...env, ...settings },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  const output = stdout + stderr;
  expect(output).not.toContain("PRIVATE KEY");
  expect(output).not.toContain(KEY.split("\n")[1] ?? "");
  return { exitCode: await child.exited, output };
}

const compare = (settings = {}) =>
  run("db/compare-github-app.ts", {
    GITHUB_APP_ID: "123",
    GITHUB_PRIVATE_KEY: KEY,
    ...settings,
  });

async function save(service: string, values: unknown, key = encryptionKey) {
  await database.query("insert into server_apps values ($1, $2)", [
    service,
    seal(key, `server/app/${service}`, JSON.stringify(values)),
  ]);
}

const hasTable = async () => {
  const { rows } = await database.query(
    "select to_regclass('server_apps') is not null as is_there",
  );
  return rows[0].is_there;
};

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "agent-tools-drop-"));
  postgres = await startPostgres(folder);
  env = {
    PATH: process.env.PATH,
    DATABASE_URL: postgres.url,
    DATABASE_URL_UNPOOLED: postgres.url,
    KEY_ENCRYPTION_KEY: encryptionKey.toString("base64"),
    OWNER_USER_ID: "user_owner",
    CLERK_CLI_CLIENT_ID: "client",
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test",
  };
  // The database as it is live: every migration before the one that drops it.
  const before = join(folder, "hosted-app/db/migrations");
  await cp(MIGRATIONS, before, { recursive: true });
  const path = join(before, "meta/_journal.json");
  const journal = await Bun.file(path).json();
  const isBefore = ({ idx }: { idx: number }) => idx < 10;
  await Bun.write(
    path,
    JSON.stringify({ ...journal, entries: journal.entries.filter(isBefore) }),
  );
  const { drizzle } = await import(
    join(HOSTED_APP, "node_modules/drizzle-orm/node-postgres")
  );
  const { migrate } = await import(
    join(HOSTED_APP, "node_modules/drizzle-orm/node-postgres/migrator")
  );
  const db = drizzle(postgres.url);
  await migrate(db, { migrationsFolder: before });
  await db.$client.end();
  database = new Client(postgres.url);
  await database.connect();
}, 60_000);

afterAll(async () => {
  await database?.end();
  await postgres?.stop();
  await rm(folder, { recursive: true });
});

beforeEach(async () => {
  if (await hasTable()) await database.query("delete from server_apps");
});

test("the same app passes, also when the key's text is wrapped another way", async () => {
  await save("github", { appId: "123", privateKey: KEY });
  expect((await compare()).exitCode).toBe(0);
  const wrapped = `\n${KEY.replaceAll("\n", "\r\n")}\n\n`;
  const { exitCode, output } = await compare({ GITHUB_PRIVATE_KEY: wrapped });
  expect({ exitCode, output }).toEqual({
    exitCode: 0,
    output: "server_apps has nothing that the settings don't have.\n",
  });
});

test("anything that would be lost stops the deploy, and stays", async () => {
  const right = { appId: "123", privateKey: KEY };
  const cases: [string, unknown, object, string][] = [
    ["github", { ...right, privateKey: OTHER_KEY }, {}, "key is another one"],
    ["github", { ...right, appId: "124" }, {}, "App ID is another one"],
    ["github", right, { GITHUB_PRIVATE_KEY: "" }, "couldn't be compared"],
    ["github", right, { GITHUB_PRIVATE_KEY: "none" }, "couldn't be compared"],
    ["linear", { clientId: "a" }, {}, "another service than GitHub"],
  ];
  for (const [service, values, settings, problem] of cases) {
    await database.query("delete from server_apps");
    await save(service, values);
    const { exitCode, output } = await compare(settings);
    expect({ problem, exitCode }).toEqual({ problem, exitCode: 1 });
    expect(output).toContain(problem);
  }
  await database.query("delete from server_apps");
  await save("github", right, randomBytes(32));
  expect((await compare()).output).toContain("couldn't be compared");
  const { rowCount } = await database.query("select from server_apps");
  expect(rowCount).toBe(1);
}, 30_000);

test("the migration drops the table, and the next deploys pass without it", async () => {
  await save("github", { appId: "123", privateKey: KEY });
  expect((await compare()).exitCode).toBe(0);
  expect(await hasTable()).toBe(true);
  expect((await run("db/migrate.ts")).exitCode).toBe(0);
  expect(await hasTable()).toBe(false);
  expect((await compare()).exitCode).toBe(0);
  expect((await run("db/migrate.ts")).exitCode).toBe(0);
});
