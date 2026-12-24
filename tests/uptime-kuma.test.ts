import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolError } from "@agent-tools/internal";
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
  KUMA_HIDDEN,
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
  kuma.state.version = "3.0.1";
  await expect(readBoard(signedIn())).rejects.toThrow("Uptime Kuma 3.0.1");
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

test("every reading tool works, signed in", async () => {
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
  expect(await call("list_incidents", { page: KUMA_SLUG }, USER)).toMatchObject(
    { incidents: [{ title: expect.any(String) }] },
  );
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

test("each tool says what it does to the world", () => {
  const changes = uptimeKuma.tools
    .filter(({ effect }) => effect !== "read")
    .map(({ name, effect, alwaysAsks }) => [
      name.replace("uptime-kuma_", ""),
      effect,
      alwaysAsks,
    ]);
  expect(changes).toEqual([
    ["create_monitor", "write", true],
    ["update_monitor", "destructive", true],
    ["pause_monitor", "destructive", true],
    ["resume_monitor", "destructive", false],
    ["delete_monitor", "destructive", true],
    ["post_incident", "destructive", true],
    ["remove_incident", "destructive", true],
    ["create_maintenance", "write", true],
    ["delete_maintenance", "destructive", true],
  ]);
});

/** What the approval shows. It must change nothing. */
async function previewOf(
  name: string,
  input: object,
  fields: Record<string, string> = USER,
) {
  const tool = uptimeKuma.tools.find(
    (each) => each.name === `uptime-kuma_${name}`,
  );
  const before = [...kuma.state.changes];
  const described = await tool?.describe?.(input, contextWith(fields));
  expect(kuma.state.changes).toEqual(before);
  expect(JSON.stringify(described)).not.toContain(KUMA_HIDDEN);
  return described?.preview;
}

/** Makes a change, as after an approval. */
async function change(
  name: string,
  input: object,
  fields: Record<string, string> = USER,
) {
  const answer = await call(name, { ...input, confirm: true }, fields);
  expect(JSON.stringify(answer)).not.toContain(KUMA_HIDDEN);
  return answer;
}

test.each(["1.23.17", "2.0.2", "2.5.13"])(
  "monitors are made, changed, paused and deleted on %s",
  async (version) => {
    kuma.state.version = version;
    const added = {
      name: "blog",
      type: "keyword",
      address: "https://blog.example.com",
      keyword: "Welcome",
      interval: 120,
    };
    expect(await previewOf("create_monitor", added)).toBe(
      [
        'Would check https://blog.example.com for the text "Welcome" every 120 seconds, with 0 retries before it counts as down.',
        "When it goes down, it tells the notifications that are on by default: Phone.",
      ].join("\n"),
    );
    expect(await change("create_monitor", added)).toEqual({
      monitor: { id: "5", name: "blog", type: "keyword" },
      tells: ["Phone"],
    });
    expect(kuma.state.monitors[5]).toMatchObject({
      url: "https://blog.example.com",
      keyword: "Welcome",
      timeout: 96,
      maxretries: 0,
      notificationIDList: { 1: true },
    });

    const slower = { monitor: "Caddy", interval: 30, name: "proxy" };
    expect(await previewOf("update_monitor", slower)).toBe(
      [
        "caddy (http, https://caddy.example.com):",
        'Name: "caddy" becomes "proxy"',
        "Seconds between: 60 becomes 30",
      ].join("\n"),
    );
    const { 1: before } = structuredClone(kuma.state.monitors);
    await change("update_monitor", slower);
    // The password and the notifications are still there.
    expect(kuma.state.monitors[1]).toEqual({
      ...before,
      name: "proxy",
      interval: 30,
      timeout: 24,
    } as never);

    expect(await previewOf("pause_monitor", { monitor: "proxy" })).toContain(
      "nobody hears about it",
    );
    await change("pause_monitor", { monitor: "proxy" });
    expect(await call("get_monitor", { monitor: "1" }, USER)).toMatchObject({
      monitor: { paused: true },
    });
    await change("resume_monitor", { monitor: "proxy" });
    expect(kuma.state.monitors[1]?.active).toBe(true);

    expect(await previewOf("delete_monitor", { monitor: "1" })).toBe(
      "proxy (http, https://caddy.example.com) would be deleted, with everything Uptime Kuma recorded about it. That can't be undone.",
    );
    await change("delete_monitor", { monitor: "1" });
    expect(kuma.state.monitors[1]).toBeUndefined();
    expect(kuma.state.changes).toEqual([
      "add",
      "editMonitor",
      "pauseMonitor",
      "resumeMonitor",
      "deleteMonitor",
    ]);
    expect(await socketsClosed()).toBe(true);
  },
);

test("pausing what is paused, and resuming what runs, does nothing", async () => {
  await change("pause_monitor", { monitor: "private" });
  await change("resume_monitor", { monitor: "caddy" });
  expect(kuma.state.changes).toEqual([]);
});

test.each([
  ["create_monitor", { name: "x", type: "http", address: "caddy" }],
  ["create_monitor", { name: "x", type: "http", address: "file:///etc" }],
  ["create_monitor", { name: "x", type: "http", address: "http://a:b@c.d" }],
  ["create_monitor", { name: "x", type: "ping", address: "http://c.d" }],
  ["create_monitor", { name: "x", type: "port", address: "c.d" }],
  ["create_monitor", { name: "x", type: "ping", address: "c.d", port: 1 }],
  ["create_monitor", { name: "x", type: "keyword", address: "http://c.d" }],
  ["create_monitor", { name: "Caddy", type: "ping", address: "c.d" }],
  ["update_monitor", { monitor: "caddy" }],
  ["update_monitor", { monitor: "caddy", address: "caddy" }],
  ["update_monitor", { monitor: "caddy", interval: 5 }],
] as const)(
  "%s with %j is refused before anything is sent",
  async (name, input) => {
    await expect(change(name, input)).rejects.toMatchObject({
      code: "invalid_input",
    });
    expect(kuma.state.changes).toEqual([]);
  },
);

test("a change takes the exact name, and only one monitor may have it", async () => {
  await expect(
    change("delete_monitor", { monitor: "cad" }),
  ).rejects.toMatchObject({ code: "not_found" });
  Object.assign(kuma.state.monitors[2] ?? {}, { name: "Caddy" });
  await expect(change("delete_monitor", { monitor: "caddy" })).rejects.toThrow(
    "2",
  );
  expect(kuma.state.changes).toEqual([]);
});

test("a password in a monitor's address stays out of what is shown", async () => {
  const url = `https://agent:${KUMA_HIDDEN}@atlas.example.com`;
  Object.assign(kuma.state.monitors[2] ?? {}, { url });
  const read = await call("get_monitor", { monitor: "atlas" }, USER);
  expect(read).toMatchObject({
    monitor: { url: "https://…@atlas.example.com" },
  });
  const input = { monitor: "atlas", address: "https://new.example.com" };
  expect(await previewOf("update_monitor", input)).toContain(
    '"https://…@atlas.example.com" becomes "https://new.example.com"',
  );
  await change("update_monitor", { monitor: "atlas", retries: 3 });
  expect(kuma.state.monitors[2]).toMatchObject({ url, maxretries: 3 });
});

test("a manual monitor isn't changed, because an edit would lose its state", async () => {
  Object.assign(kuma.state.monitors[2] ?? {}, { type: "manual" });
  await expect(
    change("update_monitor", { monitor: "atlas", name: "x" }),
  ).rejects.toThrow("change it in Uptime Kuma itself");
});

test("a refusal of Kuma's own is passed on, but not its database's words", async () => {
  const pause = () => change("pause_monitor", { monitor: "caddy" });
  kuma.state.refusal = "You do not own this monitor.";
  await expect(pause()).rejects.toThrow("You do not own this monitor.");
  kuma.state.refusal = `insert into \`monitor\` values ('${KUMA_HIDDEN}') - no such column`;
  const error = (await pause().catch((cause) => cause)) as ToolError;
  expect(error.code).toBe("upstream");
  expect(error.message).not.toContain(KUMA_HIDDEN);
});

test.each([
  ["1.23.17", true],
  ["2.5.13", false],
])("incidents go on a page and off it again on %s", async (version, isOld) => {
  kuma.state.version = version;
  const fields = { ...USER, ...PAGE };
  const incident = { title: "Disk is full", content: "Back at *noon*." };
  const preview = await previewOf("post_incident", incident, fields);
  expect(preview).toContain(
    "Everyone who can open the status page Homelab Status",
  );
  expect(preview).toContain("Disk is full\nBack at *noon*.");
  expect(preview).toContain(
    isOld ? "It replaces this one: " : "This one stays there too: ",
  );
  expect(await change("post_incident", incident, fields)).toMatchObject({
    page: KUMA_SLUG,
    incident: { title: "Disk is full", style: "warning" },
  });
  const listed = async () =>
    (await call("list_incidents", {}, fields)) as { incidents: object[] };
  expect((await listed()).incidents).toHaveLength(isOld ? 1 : 2);

  expect(await previewOf("remove_incident", {}, fields)).toContain(
    '"Disk is full": Back at *noon*.',
  );
  await change("remove_incident", {}, fields);
  expect((await listed()).incidents).toEqual([]);
});

test("a page is named when there are several and none is saved", async () => {
  expect(await call("list_pages", {}, USER)).toEqual({
    pages: [
      { slug: KUMA_SLUG, title: "Homelab Status", published: true },
      { slug: "guests", title: "For guests", published: true },
    ],
  });
  const incident = { title: "Hello", content: "There" };
  await expect(change("post_incident", incident)).rejects.toThrow(
    `Say which status page: ${KUMA_SLUG}, guests.`,
  );
  await expect(
    change("post_incident", { ...incident, page: "nope" }),
  ).rejects.toMatchObject({ code: "not_found" });
  expect(kuma.state.changes).toEqual([]);
});

const WINDOW = {
  title: "New disk",
  monitors: "caddy, 2",
  start: "2099-01-02T22:00:00-05:00",
  end: "2099-01-03T00:30:00-05:00",
};

test("maintenance is planned for some monitors and a page, and deleted", async () => {
  expect(await previewOf("create_maintenance", WINDOW)).toBe(
    [
      "From 2099-01-03 03:00 to 2099-01-03 05:30 UTC, Uptime Kuma would tell nobody when one of these goes down: caddy, atlas.",
      "It shows on no status page.",
    ].join("\n"),
  );
  const onPage = { ...WINDOW, page: "guests" };
  expect(await previewOf("create_maintenance", onPage)).toContain(
    "Everyone who can open the status page For guests (guests)",
  );
  const { maintenance } = (await change("create_maintenance", onPage)) as {
    maintenance: { id: number };
  };
  expect(maintenance).toMatchObject({
    startsAt: "2099-01-03T03:00:00.000Z",
    monitors: ["caddy", "atlas"],
    page: "guests",
  });
  const { id } = maintenance;
  expect(kuma.state.maintenances.at(-1)).toMatchObject({
    id,
    strategy: "single",
    dateRange: ["2099-01-03T03:00:00", "2099-01-03T05:30:00"],
    timezoneOption: "UTC",
  });
  expect(kuma.state.maintenanceFor[id]).toEqual({
    monitors: [{ id: 1 }, { id: 2 }],
    pages: [{ id: 2 }],
  });

  expect(await previewOf("delete_maintenance", { id })).toContain('"New disk"');
  await change("delete_maintenance", { id });
  expect(kuma.state.maintenances.map((each) => each.id)).not.toContain(id);
  await expect(change("delete_maintenance", { id })).rejects.toMatchObject({
    code: "not_found",
  });
});

test.each([
  { end: WINDOW.start },
  { start: "2020-01-01T00:00:00Z", end: "2020-01-02T00:00:00Z" },
  { start: "2099-01-02T22:00:00" },
  { monitors: " , " },
])("maintenance with %j is refused", async (wrong) => {
  await expect(
    change("create_maintenance", { ...WINDOW, ...wrong }),
  ).rejects.toMatchObject({ code: "invalid_input" });
  expect(kuma.state.changes).toEqual([]);
});

test("maintenance that begins leaves the preview of deleting it as it is", async () => {
  // An approval only counts while the preview is word for word the same.
  const previews = async () => [
    await previewOf("delete_maintenance", { id: 4 }),
    await previewOf("delete_maintenance", { id: 5 }),
  ];
  const before = await previews();
  expect(before[0]).toContain(
    '"Router firmware", from 2026-07-20 06:00 to 2026-07-20 08:00 UTC',
  );
  expect(before[1]).toContain('"Nightly backup", which repeats (cron)');
  const [once, nightly] = kuma.state.maintenances;
  Object.assign(once ?? {}, { status: "ended" });
  Object.assign(nightly ?? {}, {
    status: "under-maintenance",
    timeslotList: [
      {
        startDate: "2026-07-18T09:00:00.000Z",
        endDate: "2026-07-18T10:00:00.000Z",
      },
    ],
  });
  expect(await previews()).toEqual(before);
});

test("maintenance that can't get its monitors is taken back", async () => {
  kuma.state.refuses = "addMonitorMaintenance";
  await expect(change("create_maintenance", WINDOW)).rejects.toThrow();
  expect(kuma.state.changes).toEqual([
    "addMaintenance",
    "addMonitorMaintenance",
    "deleteMaintenance",
  ]);
  expect(kuma.state.maintenances).toHaveLength(2);
});

test("a change takes a sign-in, and a version that this was written for", async () => {
  const pause = { monitor: "caddy" };
  await expect(change("pause_monitor", pause, PAGE)).rejects.toThrow("sign");
  kuma.state.version = "3.0.0";
  const allowed = { ...USER, allowUntestedVersion: "yes" };
  expect(await call("list_monitors", {}, allowed)).toMatchObject({
    monitors: [{}, {}, {}, {}],
  });
  await expect(change("pause_monitor", pause, allowed)).rejects.toThrow(
    "This is Uptime Kuma 3.0.0, and changes only work with 1.23 and 2.x. Nothing was changed.",
  );
  expect(kuma.state.changes).toEqual([]);
});
