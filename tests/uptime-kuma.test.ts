import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { uptimeKuma } from "@agent-tools/uptime-kuma";
import type { KumaSettings } from "../packages/uptime-kuma/client";
import { connection } from "../packages/uptime-kuma/connection";
import { readBoard } from "../packages/uptime-kuma/operations/board";
import {
  listCertificates,
  listChecks,
} from "../packages/uptime-kuma/operations/checks";
import {
  getMonitor,
  listMonitors,
  summarize,
} from "../packages/uptime-kuma/operations/monitors";
import {
  getPage,
  listIncidents,
  listMaintenances,
} from "../packages/uptime-kuma/operations/page";
import { createCertificate } from "./fake-clerk";
import {
  KUMA_CODE,
  KUMA_PASSWORD,
  KUMA_SLUG,
  KUMA_TOKEN,
  KUMA_USERNAME,
  startFakeKuma,
} from "./fake-kuma";

let kuma: Awaited<ReturnType<typeof startFakeKuma>>;

beforeEach(async () => {
  kuma = await startFakeKuma();
});
afterEach(() => kuma.stop());

const publicPage = (slug = KUMA_SLUG): KumaSettings => ({
  mode: "status-page",
  address: `${kuma.address}/`,
  slug,
});

const signedIn = (changes = {}): KumaSettings => ({
  mode: "signed-in",
  address: kuma.address,
  login: { username: KUMA_USERNAME, password: KUMA_PASSWORD },
  allowUntestedVersion: false,
  ...changes,
});

async function socketsClosed() {
  const deadline = Date.now() + 1000;
  while (kuma.openSockets() > 0 && Date.now() < deadline) await Bun.sleep(5);
  return kuma.openSockets() === 0;
}

test("the public page gives published monitors, each once, and says it is cached", async () => {
  const { monitors, freshness } = listMonitors(await readBoard(publicPage()));
  expect(monitors).toMatchObject([
    {
      id: "1",
      name: "caddy",
      status: "up",
      latencyMs: 15,
      uptime24hPct: 99.87,
    },
    { id: "2", name: "atlas", status: "down", latencyMs: null },
    { id: "3", name: "bridge", status: "maintenance", certExpiryDays: null },
  ]);
  expect(freshness).toEqual({
    cachedTransport: true,
    newestBeatAt: "2026-07-17T09:22:00.123Z",
  });
});

test("signed in, every monitor is there, live, and the socket is closed", async () => {
  const board = await readBoard(signedIn());
  expect(await socketsClosed()).toBe(true);
  const { monitors, freshness } = listMonitors(board);
  expect(monitors).toMatchObject([
    { name: "caddy", status: "up", certExpiryDays: 12, validCert: true },
    { name: "atlas", status: "down", validCert: false, uptime24hPct: 50 },
    { name: "bridge", status: "maintenance", validCert: null },
    { name: "private", status: null, lastBeatAt: null },
  ]);
  expect(freshness).toEqual({
    cachedTransport: false,
    newestBeatAt: "2026-07-17T09:22:00.123Z",
  });
  expect(listMonitors(board, "down").monitors).toHaveLength(1);
});

test("one monitor comes with its latency, and is never guessed", async () => {
  const board = await readBoard(publicPage());
  expect(getMonitor(board, "CADDY")).toMatchObject({
    id: "1",
    latency: { samples: 3, avgMs: 15, minMs: 12, maxMs: 18 },
    beats: { returned: 3, oldestAt: "2026-07-17T09:20:00.000Z" },
  });
  expect(getMonitor(board, "3").name).toBe("bridge");
  expect(() => getMonitor(board, "cad")).toThrow("No monitor has the id");
});

test("the summary counts each monitor once and names the worst state", async () => {
  expect(summarize(await readBoard(publicPage()))).toMatchObject({
    monitors: { total: 3, up: 1, down: 1, maintenance: 1, unknown: 0 },
    worst: "down",
    avgLatencyMs: 18.5,
  });
  expect(summarize(await readBoard(signedIn()))).toMatchObject({
    monitors: { total: 4, unknown: 1 },
  });
});

test("checks keep their order and reason, and need a sign-in", async () => {
  const board = await readBoard(signedIn());
  expect(listChecks(board, "atlas", { limit: 1 })).toMatchObject({
    beats: [{ status: "down", msg: "connect ECONNREFUSED" }],
    returned: 1,
    available: 2,
  });
  const since = "2026-07-17T09:21:00Z";
  const { beats } = listChecks(board, "caddy", { since, limit: 20 });
  expect(beats.map(({ latencyMs }) => latencyMs)).toEqual([18, 15]);

  const page = await readBoard(publicPage());
  expect(() => listChecks(page, "caddy", { limit: 1 })).toThrow(
    "takes a sign-in",
  );
  expect(() => listCertificates(page)).toThrow("takes a sign-in");
});

test("certificates sort by expiry, and an invalid one always shows", async () => {
  const board = await readBoard(signedIn());
  expect(listCertificates(board).certificates).toMatchObject([
    { monitorName: "atlas", valid: false, issuer: "atlas.example.com" },
    { monitorName: "caddy", daysRemaining: 12, issuer: "Let's Encrypt" },
  ]);
  expect(listCertificates(board, 5).certificates).toHaveLength(1);
});

test("incidents, maintenance and the page itself", async () => {
  const page = await readBoard(publicPage());
  expect(getPage(page)).toMatchObject({
    slug: "home",
    title: "Homelab Status",
    groups: [{ name: "Core" }, { name: "Media" }],
  });
  expect(listIncidents(page)).toMatchObject({
    incidents: [{ createdAt: "2026-07-16T20:00:00.000Z" }],
  });
  expect(listMaintenances(page).maintenances).toMatchObject([
    { timeslots: [{ startsAt: "2026-07-20T06:00:00.000Z" }] },
  ]);

  const everything = await readBoard(signedIn());
  expect(getPage(everything)).toMatchObject({ slug: null });
  expect(listIncidents(everything)).toMatchObject({
    incidents: [],
    note: expect.stringContaining("public status page"),
  });
  expect(listMaintenances(everything).maintenances).toHaveLength(2);
});

test("a status page that doesn't exist fails quickly instead of hanging", async () => {
  await expect(readBoard(publicPage("nope"))).rejects.toMatchObject({
    code: "not_found",
    message: 'Uptime Kuma has no status page called "nope".',
  });
});

test.each([
  [{ ok: false, msg: "Incorrect." }, "unauthorized", "rejected the username"],
  [{ tokenRequired: true }, "unauthorized", "two-factor"],
  [
    { ok: false, msg: "Too frequently, try again later." },
    "rate_limited",
    "limiting sign-ins",
  ],
] as const)(
  "a refused sign-in explains itself: %p",
  async (reply, code, message) => {
    kuma.state.signInReply = reply;
    const error = await readBoard(signedIn()).catch((cause) => cause);
    expect(error.code).toBe(code);
    expect(error.message).toContain(message);
    expect(error.message).not.toContain(KUMA_PASSWORD);
    expect(await socketsClosed()).toBe(true);
  },
);

test("a wrong password is refused by the server's own check", async () => {
  const login = { username: KUMA_USERNAME, password: "wrong-secret" };
  const error = await readBoard(signedIn({ login })).catch((cause) => cause);
  expect(error.message).toBe(
    "Uptime Kuma rejected the username and password. Check both, and sign in again.",
  );
});

const signIn = (code = "") =>
  connection.logIn(
    { address: kuma.address },
    { username: KUMA_USERNAME, password: KUMA_PASSWORD, code },
  );

test("a password gives a token, which lasts until the password changes", async () => {
  const signed = await signIn();
  if (!("accessToken" in signed)) throw new Error("No token.");
  // It never expires, so there's nothing to renew.
  expect(signed.expiresIn).toBeUndefined();
  const accessToken = signed.accessToken;
  expect(await call("get_summary", {}, { accessToken })).toMatchObject({
    monitors: { total: 4 },
  });
  expect(await uptimeKuma.status(contextWith({ accessToken }))).toMatchObject({
    access: `signed in as ${KUMA_USERNAME}`,
  });
  expect(kuma.state.signIns).toBe(1);

  kuma.state.passwordHash = "second";
  await expect(call("get_summary", {}, { accessToken })).rejects.toMatchObject({
    code: "unauthorized",
    message: expect.stringContaining("The sign-in at Uptime Kuma has ended."),
  });
  expect(await socketsClosed()).toBe(true);
});

test("two-factor sign-in takes the code from the app", async () => {
  kuma.state.twoFactor = true;
  await expect(signIn()).rejects.toThrow("Enter the code from their");
  await expect(signIn("000000")).rejects.toThrow("didn't take that code");
  expect(await signIn(KUMA_CODE)).toMatchObject({
    accessToken: expect.stringContaining(KUMA_TOKEN),
  });
});

test("an untested version is refused unless the settings allow it", async () => {
  kuma.state.version = "2.0.1";
  await expect(readBoard(signedIn())).rejects.toThrow("Uptime Kuma 2.0.1");
  const board = await readBoard(signedIn({ allowUntestedVersion: true }));
  expect(listMonitors(board).monitors).toHaveLength(4);
});

test("a server that sends too slowly gives what it has, marked partial", async () => {
  kuma.state.isSlow = true;
  const board = await readBoard(signedIn());
  expect(summarize(board).freshness).toMatchObject({ partial: true });
  expect(await socketsClosed()).toBe(true);
}, 10_000);

test("nobody answering is one clear error, either way", async () => {
  const address = "http://127.0.0.1:1";
  for (const settings of [publicPage(), signedIn()]) {
    await expect(readBoard({ ...settings, address })).rejects.toMatchObject({
      code: "upstream",
      message: "Uptime Kuma did not answer the machine at home.",
    });
  }
});

test("a self-signed certificate is refused unless the settings allow it", async () => {
  await kuma.stop();
  const folder = await mkdtemp(join(tmpdir(), "kuma-"));
  const { key, cert } = createCertificate(folder);
  kuma = await startFakeKuma({
    key: await Bun.file(key).text(),
    cert: await Bun.file(cert).text(),
  });
  await rm(folder, { recursive: true });

  for (const settings of [publicPage(), signedIn()]) {
    await expect(readBoard(settings)).rejects.toThrow("self-signed");
    const board = await readBoard({ ...settings, acceptSelfSigned: "yes" });
    expect(listMonitors(board).monitors[0]).toMatchObject({ name: "caddy" });
  }
});

const contextWith = (fields: Record<string, string>) => ({
  userId: "user_owner",
  keys: { read: async () => ({ address: kuma.address, ...fields }) },
});
const PAGE = { statusPage: KUMA_SLUG };
const USER = { username: KUMA_USERNAME, password: KUMA_PASSWORD };

/** Runs a tool as the CLI and MCP do, with what the user saved. */
function call(name: string, input: object, fields: Record<string, string>) {
  const tool = uptimeKuma.tools.find(
    (each) => each.name === `uptime-kuma_${name}`,
  );
  if (!tool) throw new Error(`No tool ${name}.`);
  return tool.run(input, contextWith(fields));
}

test("every tool only reads, signed in", async () => {
  expect(uptimeKuma.tools).toHaveLength(8);
  for (const { effect } of uptimeKuma.tools) expect(effect).toBe("read");

  expect(await call("get_summary", {}, USER)).toMatchObject({
    monitors: { total: 4 },
  });
  expect(await call("list_monitors", { status: "down" }, USER)).toMatchObject({
    monitors: [{ name: "atlas" }],
  });
  expect(await call("get_monitor", { monitor: "1" }, USER)).toMatchObject({
    monitor: { name: "caddy" },
    freshness: { cachedTransport: false },
  });
  const since = "2026-07-17T09:21:00Z";
  expect(
    await call("list_checks", { monitor: "caddy", since }, USER),
  ).toMatchObject({ returned: 2, available: 3 });
  expect(await call("list_certificates", { days: 5 }, USER)).toMatchObject({
    certificates: [{ monitorName: "atlas" }],
  });
  expect(await call("list_maintenances", {}, USER)).toMatchObject({
    maintenances: [{}, {}],
  });
  expect(await socketsClosed()).toBe(true);
});

test("a saved status page fills in what a signed-in user can't see", async () => {
  expect(await call("list_incidents", {}, USER)).toMatchObject({
    incidents: [],
    note: expect.stringContaining("Connectors page"),
  });
  const both = { ...USER, ...PAGE };
  expect(await call("list_incidents", {}, both)).toMatchObject({
    incidents: [{ createdAt: "2026-07-16T20:00:00.000Z" }],
  });
  expect(await call("get_page", {}, both)).toMatchObject({
    page: { title: "Homelab Status" },
  });
  expect(await call("get_page", { slug: KUMA_SLUG }, USER)).toMatchObject({
    page: { title: "Homelab Status" },
  });
  // Everything else still comes from the sign-in.
  expect(await call("get_summary", {}, both)).toMatchObject({
    monitors: { total: 4 },
  });
});

test("the status says which way it reads, or what is missing", async () => {
  expect(await uptimeKuma.status(contextWith(PAGE))).toEqual({
    access: `status page ${KUMA_SLUG}`,
    monitors: "3",
    down: "1",
    worst: "down",
  });
  expect(await uptimeKuma.status(contextWith(USER))).toMatchObject({
    access: `signed in as ${KUMA_USERNAME}`,
    monitors: "4",
  });
});

test.each([
  ["list_monitors", {}, {}, "missing_key"],
  ["list_monitors", {}, { username: "me" }, "missing_key"],
  ["list_monitors", {}, { ...PAGE, address: "kuma:3001" }, "invalid_input"],
  ["list_monitors", {}, { ...USER, address: "kuma:3001" }, "invalid_input"],
  ["list_checks", { monitor: "caddy" }, PAGE, "invalid_input"],
  ["list_checks", { monitor: "caddy", since: "now" }, USER, "invalid_input"],
  ["list_certificates", {}, PAGE, "invalid_input"],
  ["get_monitor", { monitor: "cad" }, PAGE, "not_found"],
  ["get_page", { slug: "nope" }, PAGE, "not_found"],
] as const)(
  "%s %j with %j is refused as %s",
  async (name, input, fields, code) => {
    await expect(call(name, input, fields)).rejects.toMatchObject({ code });
  },
);
