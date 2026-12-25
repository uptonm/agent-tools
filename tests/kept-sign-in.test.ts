import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  setSystemTime,
  spyOn,
  test,
} from "bun:test";
import { t3Code } from "@agent-tools/t3-code";
import { t3CodeMachine } from "@agent-tools/t3-code/threads";
import type { Pool } from "pg";
import type { SignInStore } from "../apps/mcp/kept-sign-in";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { startFakeT3Code, T3_CODE_ADDRESS } from "./fake-t3-code";

// The copy of T3 Code's sign-in in Vercel's cache, so that `clock` can look at
// what runs while the database sleeps. That sign-in can start agents on the
// owner's machine. On a real Postgres, with a stand-in for the cache.

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;
let fake: ReturnType<typeof startFakeT3Code>;

/** After the settings are in place. */
async function loadApp() {
  const kept = await import("../apps/mcp/kept-sign-in");
  const { oauth } = await import("../apps/mcp/connect/oauth");
  const { changeFields } = await import("../apps/mcp/db/key-store");
  const { saveConnection } = await import("../apps/mcp/db/connections");
  const { withTokens } = await import("../apps/mcp/connect/oauth-tokens");
  return { ...kept, oauth, changeFields, saveConnection, withTokens };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
}, 60_000);
afterAll(() => stop?.());

beforeEach(async () => {
  fake = startFakeT3Code();
  await database.query("delete from connections; delete from connector_fields");
});
afterEach(async () => {
  setSystemTime();
  Reflect.deleteProperty(globalThis, VERCEL);
  await fake.stop();
});

/** Where Vercel puts its cache while it runs a request. */
const VERCEL = Symbol.for("@vercel/request-context");
const useAsVercels = (cache: SignInStore) =>
  Object.assign(globalThis, { [VERCEL]: { get: () => ({ cache }) } });

/** Keeps what it's given for as long as it's told, as Vercel's does. */
function cacheThatKeeps() {
  const kept = new Map<string, { value: unknown; until: number }>();
  return {
    kept,
    names: [] as string[],
    async get(key: string) {
      const entry = kept.get(key);
      return entry && entry.until > Date.now() ? entry.value : null;
    },
    async set(
      key: string,
      value: unknown,
      { ttl, name }: { ttl: number; name: string },
    ) {
      this.names.push(name);
      kept.set(key, { value, until: Date.now() + ttl * 1000 });
    },
  };
}

/** As if the owner had saved the address and then pressed Connect. */
async function connect({ userId = OWNER, days = 30 } = {}): Promise<string> {
  const accessToken = fake.signIn();
  const address = { address: T3_CODE_ADDRESS };
  await app.changeFields(userId, "t3-code", () => address);
  await app.saveConnection(
    userId,
    "t3-code",
    app.withTokens(
      { redirectUri: "https://tools.example.com/back", tied: address },
      { accessToken, expiresIn: (days * DAY) / 1000 },
    ),
  );
  return accessToken;
}

const countSaved = async () =>
  (await database.query("select from connections")).rowCount;

test("a copy works at T3 Code while the database sleeps", async () => {
  const store = cacheThatKeeps();
  const accessToken = await connect();
  await app.keepSignIn(OWNER, "t3-code", store);
  // So only the copy can have it.
  await database.query("delete from connections; delete from connector_fields");
  const values = await app.readKeptSignIn(OWNER, "t3-code", store);
  expect(values).toEqual({ address: T3_CODE_ADDRESS, accessToken });
  const keys = { read: async () => values ?? {} };
  expect(await t3CodeMachine({ userId: OWNER, keys })).toHaveProperty(
    "name",
    "boris",
  );
});

test("the cache only gets what the database has, encrypted, and no name says whose it is", async () => {
  const store = cacheThatKeeps();
  const accessToken = await connect();
  await app.keepSignIn(OWNER, "t3-code", store);
  const { rows } = await database.query(
    "select encrypted_values from connections",
  );
  expect([...store.kept.values()].map(({ value }) => value)).toEqual([
    { sealed: rows[0]?.encrypted_values, keptAt: expect.any(Number) },
  ]);
  const all = JSON.stringify([...store.kept.values()]);
  expect(all).not.toContain(accessToken);
  expect(all).not.toContain("t3-connect");
  expect(store.names).toEqual(["sign-in"]);
});

test("a copy is over after 6 hours, also in a cache that keeps it longer", async () => {
  const store = cacheThatKeeps();
  await connect();
  const now = Date.now();
  await app.keepSignIn(OWNER, "t3-code", store);
  const [entry] = store.kept.values();
  if (!entry) throw new Error("It kept nothing.");
  expect(entry.until - now).toBeLessThanOrEqual(6 * HOUR + 60_000);
  entry.until = Number.POSITIVE_INFINITY;
  const readAt = async (time: number) => {
    setSystemTime(new Date(time));
    return app.readKeptSignIn(OWNER, "t3-code", store);
  };
  expect(await readAt(now + 6 * HOUR - 60_000)).toBeDefined();
  expect(await readAt(now + 6 * HOUR + 60_000)).toBeUndefined();
  // Written by a clock that ran ahead.
  expect(await readAt(now - 60_000)).toBeUndefined();
});

test("a sign-in that has ended is no use as a copy either", async () => {
  const store = cacheThatKeeps();
  await connect({ days: 1 / 12 });
  await app.keepSignIn(OWNER, "t3-code", store);
  expect(await app.readKeptSignIn(OWNER, "t3-code", store)).toBeDefined();
  setSystemTime(new Date(Date.now() + 2 * HOUR));
  expect(await app.readKeptSignIn(OWNER, "t3-code", store)).toBeUndefined();
});

test("a copy opens only for the one it belongs to", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    const accessToken = await connect();
    await app.keepSignIn(OWNER, "t3-code", store);
    expect(await app.readKeptSignIn("user_b", "t3-code", store)).toBe(
      undefined,
    );
    // Even when somebody puts it in the other one's place.
    const [entry] = store.kept.values();
    if (!entry) throw new Error("It kept nothing.");
    const inHerPlace = { ...store, get: async () => entry.value };
    expect(await app.readKeptSignIn("user_b", "t3-code", inHerPlace)).toBe(
      undefined,
    );
    for (const odd of ["text", 7, { sealed: "x", keptAt: Date.now() }]) {
      const strange = { ...store, get: async () => odd };
      expect(await app.readKeptSignIn(OWNER, "t3-code", strange)).toBe(
        undefined,
      );
    }
    expect(errors.mock.calls.flat().join()).not.toContain(accessToken);
  } finally {
    errors.mockRestore();
  }
});

test("only T3 Code's sign-in may be there", async () => {
  const store = cacheThatKeeps();
  await expect(app.keepSignIn(OWNER, "linear", store)).rejects.toThrow(
    "Nobody may keep a copy",
  );
  // And disconnecting another service doesn't ask the cache at all.
  const get = spyOn(store, "get");
  expect(await app.removeKeptSignIn(OWNER, "linear", store)).toBe(true);
  expect([store.kept.size, get.mock.calls.length]).toEqual([0, 0]);
});

test("once it's removed, a look that still had the old one can't put it back", async () => {
  const store = cacheThatKeeps();
  await connect();
  await app.keepSignIn(OWNER, "t3-code", store);
  expect(await app.removeKeptSignIn(OWNER, "t3-code", store)).toBe(true);
  expect(await app.readKeptSignIn(OWNER, "t3-code", store)).toBeUndefined();
  await app.keepSignIn(OWNER, "t3-code", store);
  expect(await app.readKeptSignIn(OWNER, "t3-code", store)).toBeUndefined();
  // Vercel ends a look after 5 minutes, so later it's a new one.
  setSystemTime(new Date(Date.now() + 11 * 60_000));
  await app.keepSignIn(OWNER, "t3-code", store);
  expect(await app.readKeptSignIn(OWNER, "t3-code", store)).toBeDefined();
});

test("doesn't believe that it's gone when the cache only says nothing", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  try {
    const store = cacheThatKeeps();
    await connect();
    await app.keepSignIn(OWNER, "t3-code", store);
    const fails = async () => {
      throw new Error("The cache is down.");
    };
    for (const broken of [
      // Vercel's own client reports no error: nothing is written, and nothing found.
      { get: store.get, set: async () => {} },
      { get: async () => null, set: async () => {} },
      { get: fails, set: store.set.bind(cacheThatKeeps()) },
      { get: store.get, set: fails },
    ]) {
      expect(await app.removeKeptSignIn(OWNER, "t3-code", broken)).toBe(false);
    }
    // One failure is no reason to give up.
    let calls = 0;
    const once = {
      get: store.get,
      set: async (...entry: Parameters<SignInStore["set"]>) => {
        if (++calls > 1) await store.set(...entry);
      },
    };
    expect(await app.removeKeptSignIn(OWNER, "t3-code", once)).toBe(true);
    expect(errors.mock.calls.flat().join()).not.toContain("is down");
  } finally {
    errors.mockRestore();
  }
});

test("a cache that doesn't answer keeps nobody waiting for long", async () => {
  await connect();
  const hangs: SignInStore = {
    get: () => new Promise(() => {}),
    set: () => new Promise(() => {}),
  };
  const started = performance.now();
  const [values, isGone] = await Promise.all([
    app.readKeptSignIn(OWNER, "t3-code", hangs),
    app.removeKeptSignIn(OWNER, "t3-code", hangs),
    app.keepSignIn(OWNER, "t3-code", hangs),
  ]);
  expect([values, isGone]).toEqual([undefined, false]);
  expect(performance.now() - started).toBeLessThan(10_000);
}, 15_000);

test("Disconnect removes the copy first, and ends the sign-in", async () => {
  const store = cacheThatKeeps();
  useAsVercels(store);
  const accessToken = await connect();
  await app.keepSignIn(OWNER, "t3-code");
  expect(await app.readKeptSignIn(OWNER, "t3-code")).toBeDefined();
  // When T3 Code doesn't answer, it stays connected, and the copy is gone already.
  fake.state.instead = () => new Response("", { status: 502 });
  await expect(app.oauth.disconnect(OWNER, t3Code)).rejects.toThrow();
  expect(await countSaved()).toBe(1);
  expect(await app.readKeptSignIn(OWNER, "t3-code")).toBeUndefined();

  fake.state.instead = undefined;
  expect(await app.oauth.disconnect(OWNER, t3Code)).toEqual({
    text: "T3 Code is disconnected.",
  });
  expect(await countSaved()).toBe(0);
  expect(fake.state.sessions.has(accessToken)).toBe(false);
});

test("Disconnect says so when a copy may be left, and ends the sign-in all the same", async () => {
  const store = cacheThatKeeps();
  useAsVercels(store);
  const accessToken = await connect();
  await app.keepSignIn(OWNER, "t3-code");
  useAsVercels({ get: (key) => store.get(key), set: async () => {} });
  expect(await app.oauth.disconnect(OWNER, t3Code)).toEqual({
    text: "T3 Code is disconnected. A copy of the sign-in may still be in Vercel's cache for up to 6 hours. T3 Code doesn't take it any more.",
  });
  expect(await countSaved()).toBe(0);
  // That's true: with the copy that's left, nobody gets in.
  expect(fake.state.sessions.has(accessToken)).toBe(false);
  const values = await app.readKeptSignIn(OWNER, "t3-code");
  expect(values).toHaveProperty("accessToken", accessToken);
  const keys = { read: async () => values ?? {} };
  await expect(t3CodeMachine({ userId: OWNER, keys })).rejects.toThrow(
    "The sign-in at T3 Code has ended.",
  );
});
