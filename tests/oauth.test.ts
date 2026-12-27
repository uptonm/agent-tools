import {
  afterAll,
  beforeAll,
  beforeEach,
  expect,
  mock,
  spyOn,
  test,
} from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assistant } from "@agent-tools/assistant";
import {
  type Connector,
  type HomeBoxAsk,
  openRequest,
  type Service,
  sealReply,
  ToolError,
} from "@agent-tools/internal";
import { unifi } from "@agent-tools/unifi";
import { Client } from "pg";
import { answer } from "../apps/cli/serve/answer";
import { ASSISTANT_TOKEN, startFakeHomeAssistant } from "./fake-home-assistant";
import { ACCESS, REFRESH } from "./fake-home-assistant-sign-in";
import {
  createCloudConnector,
  createOwnServerConnector,
  startFakeOAuth,
} from "./fake-oauth";
import { toSettings } from "./local-stack";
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
  const { toolContext } = await import("../apps/mcp/calls/tool-context");
  const { changeFields } = await import("../apps/mcp/db/key-store");
  const { changesFor } = await import("../apps/mcp/connect/new-settings");
  const { db } = await import("../apps/mcp/db/client");
  const { saveHomeBox, findHomeBox } = await import("../apps/mcp/db/home-box");
  return {
    ...{ oauth, toolContext, changeFields, changesFor, db },
    ...{ saveHomeBox, findHomeBox },
  };
}

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "agent-tools-oauth-"));
  postgres = await startPostgres(folder);
  Object.assign(process.env, {
    DATABASE_URL: postgres.url,
    DATABASE_URL_UNPOOLED: postgres.url,
    KEY_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    OWNER_USER_ID: USER,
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
  setCloudApp({ clientId: "", clientSecret: "" });
  host = "tools.example.com";
  await database.query(
    "truncate connections, connection_picks, github_personal_tokens, connector_fields",
  );
  service?.stop();
  service = startFakeOAuth();
  cloud = createCloudConnector(service.url);
});

/** In the server's settings. */
const setCloudApp = (values: { clientId: string; clientSecret: string }) =>
  Object.assign(process.env, toSettings({ linear: values }));

const read = (connector: Connector) =>
  app.toolContext(USER, connector).keys.read(USER, connector.service);

const saveField = (service: Service, field: string, value: string) =>
  app.changeFields(USER, service, () => ({ [field]: value }));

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
  setCloudApp(service.app);
  await connect(cloud);
};

const countConnections = async () =>
  (await database.query("select 1 from connections")).rowCount;

test("signing in needs the state this browser got, and gives tools only an access token", async () => {
  expect(await errorOf(app.oauth.start(USER, cloud))).toStartWith(
    "missing_key: Example isn't available on this server.",
  );
  setCloudApp(service.app);
  expect(await errorOf(read(cloud))).toBe(
    "missing_key: Example isn't connected. Connect it on the Connectors page.",
  );

  const { page, state } = await startAt(cloud);
  expect(page.toString()).not.toContain(service.app.clientSecret);
  const code = service.approve(page);
  const wrong = new URLSearchParams({ code, state: `${state.slice(0, -2)}AA` });
  expect(await errorOf(app.oauth.finish(USER, cloud, wrong))).toStartWith(
    "unauthorized: This sign-in does not match the latest attempt.",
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
  const otherRefusal = await startAt(cloud);
  const unknown = new URLSearchParams({
    error: "fake-secret-in-a-nonstandard-error",
    error_description: "another fake secret",
    state: otherRefusal.state,
  });
  expect(await errorOf(app.oauth.finish(USER, cloud, unknown))).toBe(
    "unauthorized: Example was not connected, because access was not allowed.",
  );
  expect(await countConnections()).toBe(0);

  await connect(cloud);
  await saveField("linear", "team", "ENG");
  // Saved before there was a button. It isn't needed any more.
  await saveField("linear", "apiKey", "old-key");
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

/** Like T3 Code: before there's a page to open, it has to be asked for something. */
function asksFirst(connector: Connector, asking: () => Promise<void>) {
  const { connection } = connector;
  if (connection?.kind !== "oauth") throw new Error("It has no OAuth.");
  const signInPage: typeof connection.signInPage = async (client, ask) => {
    await asking();
    return connection.signInPage(client, ask);
  };
  return { ...connector, connection: { ...connection, signInPage } };
}

test("a service that is asked before its page opens keeps nothing when that fails", async () => {
  setCloudApp(service.app);
  const fails = asksFirst(cloud, async () => {
    throw new ToolError("upstream", "Example didn't answer.");
  });
  expect(await errorOf(app.oauth.start(USER, fails))).toBe(
    "upstream: Example didn't answer.",
  );
  expect(cookies.size).toBe(0);

  await connect(asksFirst(cloud, () => Bun.sleep(5)));
  expect(await read(cloud)).toHaveProperty("accessToken");

  // Nor does a failure touch what this browser is in the middle of.
  const { page, state } = await startAt(cloud);
  await errorOf(app.oauth.start(USER, fails));
  const code = service.approve(page);
  await app.oauth.finish(USER, cloud, new URLSearchParams({ code, state }));
  expect(cookies.size).toBe(0);
});

test("only the last press counts, and its answer can't be mixed with an earlier one's", async () => {
  setCloudApp(service.app);
  const first = await startAt(cloud);
  const second = await startAt(cloud);
  expect(first.state).not.toBe(second.state);
  const { state } = first;
  const code = service.approve(first.page);
  const early = new URLSearchParams({ code, state });
  expect(await errorOf(app.oauth.finish(USER, cloud, early))).toStartWith(
    "unauthorized: This sign-in does not match the latest attempt.",
  );
  expect(service.state.asked.token).toBe(0);

  // The code of the first with the state of the second: its verifier doesn't fit.
  const mixed = new URLSearchParams({ code, state: second.state });
  expect(await errorOf(app.oauth.finish(USER, cloud, mixed))).toBe(
    "unauthorized: Connect Example again.",
  );
  expect(await countConnections()).toBe(0);
});

test("an expired sign-in is refused before exchange, and a new attempt works", async () => {
  setCloudApp(service.app);
  const { page, state } = await startAt(cloud);
  const answer = new URLSearchParams({ code: service.approve(page), state });
  const clock = spyOn(Date, "now").mockReturnValue(Date.now() + 10 * 60_000);
  try {
    expect(await errorOf(app.oauth.finish(USER, cloud, answer))).toBe(
      "unauthorized: This sign-in expired before it finished. Press Connect again.",
    );
  } finally {
    clock.mockRestore();
  }
  expect(service.state.asked.token).toBe(0);
  expect(await countConnections()).toBe(0);
  await connect(cloud);
  expect(await countConnections()).toBe(1);
});

test("a key from before the button works until the user connects", async () => {
  await saveField("linear", "apiKey", "old-key");
  await saveField("linear", "team", "ENG");
  const old = { apiKey: "old-key", team: "ENG" };
  expect(await read(cloud)).toEqual(old);
  setCloudApp(service.app);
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
async function expire(service: "linear" | "assistant" = "linear") {
  const { changeConnection } = await import("../apps/mcp/db/connections");
  await changeConnection(USER, service, async (saved) => ({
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
  await saveField("assistant", "address", service.url);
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

/** Nothing here may look at a real network. */
const noSearch = async () => [];

/** A box at home, with Home Assistant next to it. It answers with the code of `serve`. */
async function startHome() {
  const home = startFakeHomeAssistant();
  const asks: HomeBoxAsk[] = [];
  let token = "";
  const box = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const opened = openRequest(token, await request.text());
      if (!opened) return Response.json({ refused: "token" }, { status: 401 });
      asks.push(opened.ask);
      const reply = {
        code: "test",
        ...(await answer(opened.ask, noSearch, [])),
      };
      return new Response(sealReply(token, opened.id, reply));
    },
  });
  await database.query("truncate machines cascade");
  const { rows } = await database.query(
    "insert into machines (user_id, name, system, token_hash) values ($1, 'box', 'linux', 'hash') returning id",
    [USER],
  );
  await app.saveHomeBox(USER, {
    machineId: rows[0].id,
    address: box.url.origin,
    ...{ accessId: "id", accessSecret: "secret", accessExpiresOn: null },
  });
  token = (await app.findHomeBox(USER))?.token ?? "";
  await saveField("assistant", "address", home.address);
  return {
    ...home,
    asks,
    async connect() {
      const { page } = await startAt(assistant);
      const back = home.signIn.approve(page);
      await app.oauth.finish(USER, assistant, back.searchParams);
    },
    async stop() {
      await Promise.all([box.stop(true), home.stop()]);
    },
  };
}

test("25 calls at once refresh a sign-in at home once, and fail together when the box is gone", async () => {
  const home = await startHome();
  home.signIn.state.expiresIn = 60;
  await home.connect();
  home.signIn.state.expiresIn = 1800;
  home.signIn.state.delayMs = 100;

  const readAll = () =>
    Promise.all(
      Array.from({ length: 25 }, async () => {
        const { accessToken, address } = await read(assistant);
        expect(address).toBe(home.address);
        return accessToken;
      }),
    );
  // Hangs when a step uses the database under the lock.
  const tokens = new Set(await readAll());
  expect(tokens.size).toBe(1);
  expect(home.signIn.asked.refresh).toBe(1);
  expect(home.signIn.isValid([...tokens][0] ?? "")).toBe(true);
  // Kept, although Home Assistant doesn't repeat it.
  await expire("assistant");
  await readAll();
  expect(home.signIn.asked.refresh).toBe(2);
  expect(home.signIn.refreshTokens.size).toBe(1);

  await expire("assistant");
  await home.stop();
  const started = performance.now();
  const failed = await Promise.all(
    Array.from({ length: 25 }, () => errorOf(read(assistant))),
  );
  expect(new Set(failed)).toEqual(
    new Set(["home_box_offline: Home Connection offline: it did not answer."]),
  );
  expect(performance.now() - started).toBeLessThan(9_000);
}, 30_000);

test("a refresh at home that fails says whether the sign-in is gone", async () => {
  const home = await startHome();
  await home.connect();
  const { state, asked, refreshTokens } = home.signIn;
  const failure = async () => {
    await expire("assistant");
    return errorOf(read(assistant));
  };
  state.isStarting = true;
  expect(await failure()).toStartWith("upstream: ");
  state.isStarting = false;
  state.name = "Printer";
  expect(await failure()).toStartWith(
    "upstream: What answers at the Home Assistant address isn't Home Assistant",
  );
  expect(asked.refresh).toBe(0);
  state.name = "Home Assistant";
  state.isUserAllowed = false;
  expect(await failure()).toStartWith(
    "unauthorized: Home Assistant doesn't let this user in",
  );
  state.isUserAllowed = true;
  expect(await read(assistant)).toHaveProperty("accessToken");

  refreshTokens.clear();
  expect(await failure()).toBe(
    "unauthorized: The sign-in at Home Assistant has ended. Connect it again on the Connectors page. It may have been removed there, or not used for 90 days.",
  );
  await home.connect();
  expect(await read(assistant)).toHaveProperty("accessToken");
  await home.stop();
});

test("a code goes to the address where the user approved, and older versions work", async () => {
  const home = await startHome();
  const other = startFakeHomeAssistant();
  home.signIn.state.knowsPkce = false;
  const { page } = await startAt(assistant);
  const back = home.signIn.approve(page);
  await saveField("assistant", "address", other.address);
  await app.oauth.finish(USER, assistant, back.searchParams);
  expect(home.signIn.asked.exchange).toBe(1);
  expect(other.seen).toEqual([]);
  const CHANGED =
    "unauthorized: The Home Assistant address changed since you connected. Connect it again on the Connectors page.";
  expect(await errorOf(read(assistant))).toBe(CHANGED);
  // Also when it's time to refresh.
  await expire("assistant");
  expect(await errorOf(read(assistant))).toBe(CHANGED);
  expect(other.seen).toEqual([]);
  expect(home.signIn.asked.refresh).toBe(0);
  await Promise.all([home.stop(), other.stop()]);
});

test("a long-lived token from before works at home until the user connects", async () => {
  const home = await startHome();
  await saveField("assistant", "token", ASSISTANT_TOKEN);
  const address = home.address;
  expect(await read(assistant)).toEqual({ address, token: ASSISTANT_TOKEN });
  await home.connect();
  expect(await read(assistant)).toEqual({
    address,
    accessToken: expect.stringMatching(ACCESS),
  });
  const kinds = home.asks
    .filter((ask) => JSON.stringify(ask).includes(REFRESH))
    .map(({ kind }) => kind);
  expect(kinds.filter((kind) => kind !== "sign-in")).toEqual([]);
  await app.oauth.disconnect(USER, assistant);
  expect(home.signIn.refreshTokens.size).toBe(0);
  await home.stop();
});

test("a call during a Save never gets the old key with the new address", async () => {
  const pairs = ["old", "new"].map((name) => ({
    ...{ address: `http://${name}`, site: name, apiKey: name },
  }));
  const [first = {}] = pairs;
  await app.changeFields(USER, "unifi", () => first);
  let isSaving = true;
  const saveOften = async () => {
    for (let round = 1; round <= 60; round++) {
      const { changesFor } = app;
      const entered = pairs[round % 2] ?? {};
      await app.changeFields(USER, "unifi", (saved) =>
        changesFor(unifi, saved, entered, false),
      );
    }
    isSaving = false;
  };
  const seen = new Set<string>();
  const readOften = async () => {
    while (isSaving) seen.add(JSON.stringify(await read(unifi)));
  };
  await Promise.all([saveOften(), readOften(), readOften(), readOften()]);
  const mixed = [...seen].filter((text) => {
    const { address, site, apiKey } = JSON.parse(text);
    return address !== `http://${apiKey}` || site !== apiKey;
  });
  expect(seen.size).toBe(2);
  expect(mixed).toEqual([]);

  // Two at once: whoever comes second decides about what the first one saved.
  const move = (address: string) =>
    app
      .changeFields(USER, "unifi", (saved) =>
        app.changesFor(unifi, saved, { address }, true),
      )
      .then(() => read(unifi));
  await Promise.all([move("http://a"), move("http://b")]).catch(() => {});
  const { rows } = await database.query("select field from connector_fields");
  expect(rows.map(({ field }) => field).toSorted()).toEqual([
    "address",
    "site",
  ]);
});
