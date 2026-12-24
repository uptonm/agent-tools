import { afterAll, beforeAll, beforeEach, expect, mock, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Connector, ToolError } from "@agent-tools/internal";
import { Client } from "pg";
import {
  createCloudConnector,
  createOwnServerConnector,
  startFakeOAuth,
} from "./fake-oauth";
import { startPostgres } from "./postgres";

// The hosted app's OAuth, on a real Postgres. Only the service and the browser are fakes.

const HOSTED_APP = join(import.meta.dir, "../apps/mcp");
const USER = "user_owner";

const cookies = new Map<string, string>();
let host = "tools.example.com";
mock.module(Bun.resolveSync("next/headers", HOSTED_APP), () => ({
  headers: async () => new Headers({ host }),
  cookies: async () => ({
    get: (name: string) => {
      const value = cookies.get(name);
      return value === undefined ? undefined : { value };
    },
    set: (name: string, value: string) => cookies.set(name, value),
    delete: ({ name }: { name: string }) => cookies.delete(name),
  }),
}));

let service: ReturnType<typeof startFakeOAuth>;
let cloud: Connector;
const ownServer = createOwnServerConnector();
let folder: string;
let postgres: Awaited<ReturnType<typeof startPostgres>>;
let database: Client;
let app: Awaited<ReturnType<typeof loadApp>>;

/** After the settings and the fake browser are in place. */
async function loadApp() {
  const { oauth } = await import("../apps/mcp/connect/oauth");
  const { toolContext } = await import("../apps/mcp/tool-context");
  const { saveServerApp } = await import("../apps/mcp/db/server-apps");
  const { saveField } = await import("../apps/mcp/db/key-store");
  const { db } = await import("../apps/mcp/db/client");
  return { oauth, toolContext, saveServerApp, saveField, db };
}

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "agent-tools-oauth-"));
  postgres = await startPostgres(folder);
  Object.assign(process.env, {
    DATABASE_URL: postgres.url,
    DATABASE_URL_UNPOOLED: postgres.url,
    KEY_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    OWNER_USER_ID: USER,
    CLERK_CLI_CLIENT_ID: "client",
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test",
  });
  const { exitCode, stderr } = Bun.spawnSync(
    [process.execPath, "db/migrate.ts"],
    { cwd: HOSTED_APP, env: process.env },
  );
  if (exitCode !== 0) throw new Error(stderr.toString());
  database = new Client(postgres.url);
  await database.connect();
  app = await loadApp();
}, 60_000);

afterAll(async () => {
  await app.db().$client.end();
  // That doesn't wait for Postgres to notice, which would then cut them off.
  const others =
    "select 1 from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()";
  while ((await database.query(others)).rowCount) await Bun.sleep(5);
  database.on("error", () => {});
  await database.end();
  await postgres.stop();
  await rm(folder, { recursive: true });
});

beforeEach(async () => {
  cookies.clear();
  host = "tools.example.com";
  await database.query("truncate connections, server_apps, connector_fields");
  service?.stop();
  service = startFakeOAuth();
  cloud = createCloudConnector(service.url);
});

const read = (connector: Connector) =>
  app.toolContext(USER, connector).keys.read(USER, connector.service);

const errorOf = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => undefined,
    (thrown) => thrown,
  );
  if (error instanceof ToolError) return `${error.code}: ${error.message}`;
  throw error ?? new Error("It didn't fail.");
};

async function startAt(connector: Connector) {
  const page = new URL((await app.oauth.start(USER, connector)) ?? "");
  const state = page.searchParams.get("state") ?? "";
  return { page, state };
}

async function connect(connector: Connector) {
  const { page, state } = await startAt(connector);
  const code = service.approve(page);
  await app.oauth.finish(USER, connector, new URLSearchParams({ code, state }));
}

const connectCloud = async () => {
  await app.saveServerApp("linear", service.app);
  await connect(cloud);
};

const countConnections = async () =>
  (await database.query("select 1 from connections")).rowCount;

test("signing in needs the state this browser got, and gives tools only an access token", async () => {
  expect(await errorOf(app.oauth.start(USER, cloud))).toStartWith(
    "missing_key: This server has no Example app yet.",
  );
  await app.saveServerApp("linear", service.app);
  expect(await errorOf(read(cloud))).toBe(
    "missing_key: Example isn't connected. Connect it on the Connectors page.",
  );

  const { page, state } = await startAt(cloud);
  expect(page.toString()).not.toContain(service.app.clientSecret);
  const code = service.approve(page);
  const wrong = new URLSearchParams({ code, state: `${state.slice(0, -2)}AA` });
  const NOT_STARTED = "unauthorized: This sign-in was not started here";
  expect(await errorOf(app.oauth.finish(USER, cloud, wrong))).toStartWith(
    NOT_STARTED,
  );
  // That used up the sign-in, so the right state is too late.
  const right = new URLSearchParams({ code, state });
  expect(await errorOf(app.oauth.finish(USER, cloud, right))).toStartWith(
    NOT_STARTED,
  );
  expect(service.state.asked.token).toBe(0);

  const mixedUp = await startAt(cloud);
  const elsewhere = new URLSearchParams({
    code: service.approve(mixedUp.page),
    iss: "https://other.example.com",
    state: mixedUp.state,
  });
  expect(await errorOf(app.oauth.finish(USER, cloud, elsewhere))).toBe(
    "unauthorized: Someone else sent this code.",
  );
  expect(service.state.asked.token).toBe(0);

  const denied = await startAt(cloud);
  const no = new URLSearchParams({
    error: "access_denied",
    state: denied.state,
  });
  expect(await errorOf(app.oauth.finish(USER, cloud, no))).toBe(
    "unauthorized: Example was not connected, because access was not allowed.",
  );
  expect(await countConnections()).toBe(0);

  await connect(cloud);
  await app.saveField(USER, "linear", "team", "ENG");
  // Saved before there was a button. It isn't needed any more.
  await app.saveField(USER, "linear", "apiKey", "old-key");
  const values = await read(cloud);
  expect(values).toEqual({
    team: "ENG",
    clientId: service.app.clientId,
    accessToken: [...service.state.access][0] ?? "",
  });
  const { rows } = await database.query("select * from connections");
  expect(JSON.stringify(rows)).not.toContain(values.accessToken ?? "");
  expect(service.state.asked).toEqual({ token: 1, refresh: 0, revoke: 0 });
});

test("a key from before the button works until the user connects", async () => {
  await app.saveField(USER, "linear", "apiKey", "old-key");
  await app.saveField(USER, "linear", "team", "ENG");
  const old = { apiKey: "old-key", team: "ENG" };
  expect(await read(cloud)).toEqual(old);
  await app.saveServerApp("linear", service.app);
  expect(await read(cloud)).toEqual(old);
  await connect(cloud);
  expect(await read(cloud)).not.toHaveProperty("apiKey");
  // It isn't used in place of a sign-in that has stopped working.
  await expire();
  service.state.refresh.clear();
  expect(await errorOf(read(cloud))).toStartWith("unauthorized:");
});

test("calls at once spend a refresh token once, and all get the new pair", async () => {
  service.state.expiresIn = 60;
  await connectCloud();
  const old = [...service.state.access][0] ?? "";
  service.state.expiresIn = 3600;
  service.state.delayMs = 100;

  // More than the pool has connections, so none may be needed under the lock.
  const tokens = await Promise.all(
    Array.from({ length: 25 }, async () => (await read(cloud)).accessToken),
  );
  expect(new Set(tokens).size).toBe(1);
  expect(tokens[0]).not.toBe(old);
  expect(service.state.access).toContain(tokens[0] ?? "");
  expect(service.state.asked.refresh).toBe(1);

  // The new refresh token was saved too: the next one works, again and again.
  for (const round of [2, 3]) {
    await expire();
    await read(cloud);
    expect(service.state.asked.refresh).toBe(round);
  }
});

/** As if the access token's time were up. */
async function expire() {
  const { changeConnection } = await import("../apps/mcp/db/connections");
  await changeConnection(USER, "linear", async (saved) => ({
    ...saved,
    expiresAt: new Date(0).toISOString(),
  }));
}

test("a service that keeps its refresh token doesn't lose it", async () => {
  service.state.rotates = false;
  await connectCloud();
  for (const round of [1, 2]) {
    await expire();
    await read(cloud);
    expect(service.state.asked.refresh).toBe(round);
  }
});

test("a refresh that fails changes nothing, and one that's refused says to connect again", async () => {
  await connectCloud();
  await expire();
  service.state.isDown = true;
  expect(await errorOf(read(cloud))).toBe("upstream: Example is down.");
  service.state.isDown = false;
  expect(await read(cloud)).toHaveProperty("accessToken");

  await expire();
  service.state.refresh.clear();
  expect(await errorOf(read(cloud))).toBe(
    "unauthorized: Connect Example again.",
  );
  // Still there, so the page can offer to connect it again.
  expect(await countConnections()).toBe(1);
  await connect(cloud);
  expect(await read(cloud)).toHaveProperty("accessToken");
});

test("Disconnect ends the sign-in at the service, also during a refresh", async () => {
  await connectCloud();
  service.state.isDown = true;
  expect(await errorOf(app.oauth.disconnect(USER, cloud))).toBe(
    "upstream: Example is down.",
  );
  expect(await countConnections()).toBe(1);

  service.state.isDown = false;
  await expire();
  service.state.delayMs = 200;
  const reading = read(cloud);
  await Bun.sleep(100);
  await app.oauth.disconnect(USER, cloud);
  await reading;
  expect(service.state.asked).toMatchObject({ refresh: 1 });
  expect(service.state.access.size + service.state.refresh.size).toBe(0);
  expect(await countConnections()).toBe(0);
  // A second press has nothing left to do.
  await app.oauth.disconnect(USER, cloud);
});

test("a user's own server needs its address first, and no app", async () => {
  expect(await errorOf(app.oauth.start(USER, ownServer))).toBe(
    "missing_key: No assistant address yet. Add it on the Connectors page.",
  );
  await app.saveField(USER, "assistant", "address", service.url);
  service.state.expiresIn = 60;
  await connect(ownServer);

  // It refreshes as the address the user signed in from, wherever the call came in.
  host = "elsewhere.example.com";
  const { address, accessToken = "", ...rest } = await read(ownServer);
  expect(address).toBe(service.url);
  expect(service.state.access).toContain(accessToken);
  expect(service.state.asked.refresh).toBe(1);
  expect(rest).toEqual({});
});
