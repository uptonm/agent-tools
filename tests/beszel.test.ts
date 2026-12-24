import { afterEach, beforeEach, expect, test } from "bun:test";
import { beszel } from "@agent-tools/beszel";
import { createBeszelClient } from "../packages/beszel/client";
import { connection } from "../packages/beszel/connection";
import { listAlerts } from "../packages/beszel/operations/alerts";
import { getContainerMetrics } from "../packages/beszel/operations/container-metrics";
import {
  getContainer,
  listContainers,
} from "../packages/beszel/operations/containers";
import { getDiskHealth } from "../packages/beszel/operations/disk-health";
import { windowFrom } from "../packages/beszel/operations/history";
import { getMetrics } from "../packages/beszel/operations/metrics";
import { getOverview } from "../packages/beszel/operations/overview";
import { getSystem, listSystems } from "../packages/beszel/operations/systems";
import {
  BESZEL_CODE,
  BESZEL_EMAIL,
  BESZEL_LOG,
  BESZEL_PASSWORD,
  BESZEL_TOKEN,
  startFakeBeszel,
} from "./fake-beszel";

let hub: ReturnType<typeof startFakeBeszel>;

beforeEach(() => {
  hub = startFakeBeszel();
});
afterEach(() => hub.stop());

const connect = (settings: { address?: string; password?: string } = {}) =>
  createBeszelClient({
    address: `${hub.address}/`,
    email: BESZEL_EMAIL,
    password: BESZEL_PASSWORD,
    ...settings,
  });

test("a system that never reported has no load", async () => {
  const systems = await listSystems(connect());
  expect(systems).toHaveLength(5);
  expect(systems.find(({ id }) => id === "sys1")).toEqual({
    id: "sys1",
    name: "boris",
    status: "up",
    host: "192.0.2.10",
    port: "45876",
    agentVersion: "0.18.7",
    uptimeSeconds: 123456,
    cpuPct: 12.4,
    memoryPct: 38.2,
    diskPct: 61.7,
    loadAvg: [0.5, 0.7, 0.9],
    updatedAt: "2026-07-17T09:59:30.123Z",
  });
  expect(systems.find(({ id }) => id === "sys3")).toMatchObject({
    status: "pending",
    cpuPct: null,
    agentVersion: null,
  });
  expect(await listSystems(connect(), "down")).toMatchObject([
    { name: "atlas" },
  ]);
});

test("a system is found by id or exact name, and never guessed", async () => {
  const client = connect();
  expect(await getSystem(client, "BORIS")).toMatchObject({
    id: "sys1",
    stats: { cpuPct: 12, temperaturesC: { k10temp: 52 }, swapGb: null },
  });
  expect(await getSystem(client, "sys2")).toMatchObject({ stats: null });
  await expect(getSystem(client, "bori")).rejects.toThrow(
    "No system has the id",
  );
  await expect(getSystem(client, "twin")).rejects.toThrow(
    "twin (sys4), Twin (sys5). Use the id.",
  );
});

test("containers come with their health in words", async () => {
  const client = connect();
  const { system, containers } = await listContainers(client, "boris", 1);
  expect(system).toEqual({ id: "sys1", name: "boris" });
  expect(containers).toMatchObject([
    { name: "caddy", health: "healthy", updatedAt: "2026-07-17T09:59:30.123Z" },
  ]);
  expect(await getContainer(client, "boris", "Legacy")).toMatchObject({
    id: "c2",
    health: "none",
  });
  await expect(getContainer(client, "boris", "cad")).rejects.toThrow(
    "No container has the id",
  );
});

test("history keeps the newest samples, oldest first, and says when it cut some", async () => {
  const client = connect();
  const all = await getMetrics(
    client,
    "boris",
    windowFrom({ since: "60m", max: 10 }),
  );
  expect(all).toMatchObject({ interval: "1m", truncated: false });
  expect(all.points.map(({ cpuPct }) => cpuPct)).toEqual([10, 11, 12]);

  const cut = await getMetrics(
    client,
    "boris",
    windowFrom({ since: "60m", max: 2 }),
  );
  expect(cut.truncated).toBe(true);
  expect(cut.points.map(({ cpuPct }) => cpuPct)).toEqual([11, 12]);
});

test.each([
  ["2h", "1m"],
  ["3h", "10m"],
  ["1d", "20m"],
  ["2d", "120m"],
  ["6d", "480m"],
])("a window of %s uses %s samples", (since, interval) => {
  expect(windowFrom({ since, max: 1 }).interval).toBe(interval as "1m");
  expect(windowFrom({ since, max: 1 }, "480m").interval).toBe("480m");
});

test("a window that can't be read is refused", () => {
  for (const since of ["yesterday-ish", "", "5w", "999999999999d"]) {
    expect(() => windowFrom({ since, max: 1 })).toThrow("since must look like");
  }
});

test("container history reads both agent formats and skips samples without it", async () => {
  const client = connect();
  const window = windowFrom({ since: "60m", max: 10 });
  const caddy = await getContainerMetrics(client, "boris", "CADDY", window);
  expect(caddy).toMatchObject({
    container: "caddy",
    points: [
      { cpuPct: 0.3, netSentBytesPerSec: 1200, netRecvBytesPerSec: 3400 },
    ],
  });
  const legacy = await getContainerMetrics(client, "boris", "legacy", window);
  expect(legacy.points.map((point) => point.netSentBytesPerSec)).toEqual([
    800, 524288,
  ]);
  await expect(
    getContainerMetrics(client, "boris", "nope", window),
  ).rejects.toThrow("These did: caddy, legacy.");
  expect(
    await getContainerMetrics(client, "atlas", "caddy", window),
  ).toMatchObject({
    points: [],
    note: "atlas has no container samples in this window.",
  });
});

test("disk health drops a malformed attribute, and an old hub has none", async () => {
  const client = connect();
  const { devices } = await getDiskHealth(client, "boris");
  expect(devices).toMatchObject([
    { name: "sda", state: "PASSED", temperatureC: 34 },
  ]);
  expect(devices[0]?.attributes).toHaveLength(1);
  expect(await getDiskHealth(client, "atlas")).toMatchObject({
    devices: [],
    note: "atlas reports no SMART disks.",
  });

  delete hub.records.smart_devices;
  expect(await getDiskHealth(client, "boris")).toMatchObject({
    devices: [],
    note: "This hub is too old for SMART data.",
  });
});

test("alerts can be narrowed to a system and to the ones firing", async () => {
  const client = connect();
  const filter = { active: false, limit: 100 };
  expect(await listAlerts(client, filter)).toMatchObject([
    { type: "CPU", systemName: "boris", triggered: true, threshold: 80 },
    { type: "Status", systemName: "atlas", triggered: false },
  ]);
  expect(await listAlerts(client, { ...filter, system: "atlas" })).toHaveLength(
    1,
  );
  expect(
    await listAlerts(client, { ...filter, system: "atlas", active: true }),
  ).toEqual([]);
});

test("the overview counts systems by status", async () => {
  expect(await getOverview(connect())).toMatchObject({
    systems: { total: 5, up: 1, down: 1, paused: 2, pending: 1 },
    activeAlerts: 1,
  });
});

test("a long list is read page by page", async () => {
  const [first] = hub.records.containers ?? [];
  hub.records.containers = Array.from({ length: 620 }, (_, index) => ({
    ...first,
    id: `c${index}`,
  }));
  const { containers } = await listContainers(connect(), "boris", 610);
  expect(new Set(containers.map(({ id }) => id)).size).toBe(610);
});

test("one sign-in serves a call", async () => {
  await getOverview(connect());
  expect(hub.state.signIns).toBe(1);
});

const RIGHT = { email: BESZEL_EMAIL, password: BESZEL_PASSWORD };
const signIn = (entered: Record<string, string> = RIGHT) =>
  connection.logIn({ address: hub.address }, entered);

test("a password gives a token, which gives the next one and says whose it is", async () => {
  const signedIn = await signIn();
  if (!("accessToken" in signedIn)) throw new Error("No token.");
  const { accessToken: token, expiresIn = 0 } = signedIn;
  // Halfway through the week that it lasts.
  expect(Math.round(expiresIn / 3600)).toBe(84);
  const client = createBeszelClient({ address: hub.address, token });
  expect(await client.userId()).toBe("user1");
  expect(await listSystems(client)).toHaveLength(5);
  expect(hub.state).toMatchObject({ signIns: 1, renewals: 1 });

  const settings = { address: hub.address };
  const client2 = { app: {}, settings, redirectUri: "" };
  const next = await connection.refresh?.(client2, token);
  expect(next?.accessToken).toEndWith(BESZEL_TOKEN);
  expect(next?.accessToken).not.toBe(token);
});

test("an ended token is an error, and not an empty hub", async () => {
  const signedIn = await signIn();
  if (!("accessToken" in signedIn)) throw new Error("No token.");
  hub.forgetTokens();
  const settings = { address: hub.address, token: signedIn.accessToken };
  await expect(listSystems(createBeszelClient(settings))).rejects.toMatchObject(
    {
      code: "unauthorized",
      message: expect.stringContaining("The sign-in at Beszel has ended."),
    },
  );
});

test("with two-factor sign-in, the code from the email comes second", async () => {
  hub.state.twoFactor = true;
  const halfway = await signIn();
  if (!("goesOn" in halfway)) throw new Error("No code was asked for.");
  expect(halfway.goesOn).toEqual({ mfaId: "mfa1", otpId: "otp1" });
  const withCode = (code: string) => signIn({ ...halfway.goesOn, code });
  await expect(withCode("000000")).rejects.toMatchObject({
    code: "unauthorized",
    message: expect.stringContaining("That code is wrong"),
  });
  expect(await withCode(BESZEL_CODE)).toMatchObject({
    accessToken: expect.stringContaining(BESZEL_TOKEN),
  });
});

test("a failed sign-in never repeats the password or email", async () => {
  const secret = "wrong-secret";
  const rejected = listSystems(connect({ password: secret }));
  await expect(rejected).rejects.toMatchObject({
    code: "unauthorized",
    message:
      "Beszel rejected the email and password. Check both, and sign in again.",
  });

  hub.state.passwordSignIn = false;
  await expect(listSystems(connect())).rejects.toMatchObject({
    code: "unauthorized",
    message: expect.stringContaining("password sign-in turned off"),
  });

  const nobody = listSystems(connect({ address: "http://127.0.0.1:1" }));
  await expect(nobody).rejects.toMatchObject({
    code: "upstream",
    message: "Beszel did not answer the machine at home.",
  });
});

test("a hub whose records changed shape is reported, not guessed at", async () => {
  hub.records.systems = [{ id: "sys1", name: "boris", status: "sleeping" }];
  await expect(listSystems(connect())).rejects.toMatchObject({
    code: "upstream",
    message: expect.stringContaining("hub version 0.18"),
  });
});

/** Runs a tool as the CLI and MCP do, with what the user saved. */
function call(name: string, input: object = {}, fields = {}) {
  const tool = beszel.tools.find((each) => each.name === `beszel_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it needs.
  return tool.run(input, contextWith(fields)) as Promise<any>;
}
const contextWith = (fields: Record<string, string>) => ({
  userId: "user_owner",
  keys: {
    read: async () => ({
      address: hub.address,
      email: BESZEL_EMAIL,
      password: BESZEL_PASSWORD,
      ...fields,
    }),
  },
});

test("each tool says what it does to the world", () => {
  const namesWith = (effect: string) =>
    beszel.tools
      .filter((tool) => tool.effect === effect)
      .map(({ name }) => name.replace("beszel_", ""));
  expect(namesWith("read")).toHaveLength(12);
  expect(namesWith("write")).toEqual([
    "create_alert",
    "create_quiet_hours",
    "add_system",
  ]);
  expect(namesWith("destructive")).toEqual([
    "update_alert",
    "delete_alert",
    "delete_quiet_hours",
    "rename_system",
    "pause_system",
    "resume_system",
    "delete_system",
  ]);
  const free = beszel.tools.filter(
    ({ effect, alwaysAsks }) => effect !== "read" && !alwaysAsks,
  );
  expect(free.map(({ name }) => name)).toEqual([
    "beszel_create_alert",
    "beszel_rename_system",
    "beszel_resume_system",
  ]);
});

test("every reading tool takes the inputs home's commands took", async () => {
  expect(await call("list_systems", { status: "down" })).toMatchObject({
    systems: [{ name: "atlas" }],
  });
  expect(await call("get_system", { system: "boris" })).toMatchObject({
    system: { id: "sys1" },
  });
  expect(await call("list_containers", { system: "boris" })).toMatchObject({
    containers: [{ name: "caddy" }, { name: "legacy" }],
  });
  expect(
    await call("get_container", { system: "boris", container: "caddy" }),
  ).toMatchObject({ container: { name: "caddy" } });
  expect(
    await call("get_metrics", { system: "boris", interval: "1m", max: 1 }),
  ).toMatchObject({ truncated: true });
  expect(
    await call("get_container_metrics", {
      system: "boris",
      container: "caddy",
    }),
  ).toMatchObject({ container: "caddy" });
  expect(await call("get_disk_health", { system: "boris" })).toMatchObject({
    devices: [{ name: "sda" }],
  });
  expect(await call("list_alerts", { active: true })).toMatchObject({
    alerts: [{ type: "CPU" }],
  });
  expect(await call("get_overview")).toMatchObject({ activeAlerts: 1 });
});

test.each([
  ["get_system", { system: "nope" }, "not_found"],
  ["get_system", { system: "twin" }, "ambiguous"],
  ["get_system", {}, "invalid_input"],
  ["list_containers", { system: "boris", limit: 501 }, "invalid_input"],
  ["get_metrics", { system: "boris", since: "soon" }, "invalid_input"],
  [
    "get_container_metrics",
    { system: "boris", container: "nope" },
    "not_found",
  ],
] as const)("%s %j is refused as %s", async (name, input, code) => {
  await expect(call(name, input)).rejects.toMatchObject({ code });
});

test("the status sums up the hub, and says what is missing", async () => {
  expect(await beszel.status(contextWith({}))).toEqual({
    systems: "5",
    down: "atlas",
    activeAlerts: "1",
  });
  await expect(
    beszel.status(contextWith({ password: "" })),
  ).rejects.toMatchObject({ code: "missing_key" });
  await expect(
    beszel.status(contextWith({ address: "localhost:8090" })),
  ).rejects.toMatchObject({
    code: "invalid_input",
    message: expect.stringContaining("http://"),
  });
});

/** The same for a change that somebody allowed. */
const change = (name: string, input: object) =>
  call(name, { ...input, confirm: true });
/** What a person sees who is asked to allow it. */
const previewOf = async (name: string, input: object) =>
  (
    await beszel.tools
      .find((each) => each.name === `beszel_${name}`)
      ?.describe?.(input, contextWith({}))
  )?.preview;

const rowsOf = (collection: string) => hub.records[collection] ?? [];

test("an alert is made, changed and deleted, and there's one of a type", async () => {
  const input = { system: "atlas", type: "Disk", threshold: 90 };
  expect(await previewOf("create_alert", input)).toBe(
    "Would send you a notification about atlas when Disk is above 90% for 10 min.",
  );
  await change("create_alert", input);
  const { alerts } = await call("list_alerts", { system: "atlas" });
  const alert = alerts.find((each: { type: string }) => each.type === "Disk");
  expect(alert).toMatchObject({ threshold: 90, minMinutes: 10 });
  await expect(change("create_alert", input)).rejects.toThrow(
    `Change it with beszel_update_alert: ${alert.id}.`,
  );

  const wanted = { alert: alert.id, threshold: 80 };
  expect(await previewOf("update_alert", wanted)).toBe(
    "The alert on atlas when Disk is above 90% for 10 min.\nThreshold: 90 becomes 80",
  );
  await change("update_alert", wanted);
  expect(rowsOf("alerts").find(({ id }) => id === alert.id)).toMatchObject({
    value: 80,
    min: 10,
  });
  // The other alerts are as before.
  expect(rowsOf("alerts")[0]).toMatchObject({ name: "CPU", value: 80 });

  expect(await previewOf("delete_alert", { alert: alert.id })).toContain(
    "The alert on atlas when Disk is above 80% for 10 min would be gone.",
  );
  await change("delete_alert", { alert: alert.id });
  expect(rowsOf("alerts").map(({ id }) => id)).toEqual(["alert1", "alert2"]);
});

test("quiet hours are shown in UTC, and belong to whoever is signed in", async () => {
  const once = {
    system: "boris",
    start: "2099-12-24T22:00:00-05:00",
    end: "2099-12-25T07:00:00-05:00",
  };
  expect(await previewOf("create_quiet_hours", once)).toBe(
    "Would mean no notifications about boris, from 2099-12-25 03:00 to 2099-12-25 12:00 UTC, also when something is down.",
  );
  await change("create_quiet_hours", once);
  expect(rowsOf("quiet_hours").at(-1)).toMatchObject({
    user: "user1",
    system: "sys1",
    type: "one-time",
    start: "2099-12-25T03:00:00.000Z",
  });
  expect(
    await previewOf("create_quiet_hours", {
      ...once,
      system: undefined,
      allSystems: true,
      daily: true,
    }),
  ).toContain("about every system, every day from 03:00 to 12:00 UTC");

  const { quietHours } = await call("list_quiet_hours");
  expect(quietHours).toMatchObject([
    { systemName: "boris", daily: false },
    { id: "quiet1", systemName: null, daily: true },
  ]);
  const [{ id }] = quietHours;
  expect(await previewOf("delete_quiet_hours", { id })).toContain("boris");
  await change("delete_quiet_hours", { id });
  expect(rowsOf("quiet_hours")).toHaveLength(1);
});

test("a system is added, renamed, paused, resumed and deleted", async () => {
  const input = { name: "nas", host: "192.0.2.30" };
  expect(await previewOf("add_system", input)).toContain(
    "the hub would connect to 192.0.2.30 on port 45876",
  );
  await change("add_system", input);
  expect(rowsOf("systems").at(-1)).toMatchObject({
    ...input,
    port: "45876",
    users: ["user1"],
  });

  await change("rename_system", { system: "nas", name: "storage" });
  await expect(
    change("rename_system", { system: "storage", name: "Boris" }),
  ).rejects.toThrow("Another system is called boris (sys1) already.");

  const system = "storage";
  expect(await previewOf("pause_system", { system })).toContain(
    "None of its alerts fire until it's resumed",
  );
  await change("pause_system", { system });
  expect(rowsOf("systems").at(-1)).toMatchObject({ status: "paused" });
  await change("resume_system", { system });
  expect(rowsOf("systems").at(-1)).toMatchObject({ status: "pending" });
  await expect(change("resume_system", { system })).rejects.toThrow(
    "storage isn't paused. It's pending.",
  );

  expect(await previewOf("delete_system", { system: "boris" })).toContain(
    "with everything Beszel recorded about it, and your alerts on it: 1. That can't be undone.",
  );
  await change("delete_system", { system });
  expect(rowsOf("systems").map(({ name }) => name)).not.toContain("storage");
});

test("a system that goes up or down leaves the previews as they are", async () => {
  // An approval only counts while the preview is word for word the same.
  const previews = async () => [
    await previewOf("rename_system", { system: "atlas", name: "atlas-2" }),
    await previewOf("pause_system", { system: "atlas" }),
    await previewOf("delete_system", { system: "atlas" }),
  ];
  const before = await previews();
  expect(before[1]).toStartWith("Beszel would stop watching atlas, at ");
  const row = rowsOf("systems").find(({ name }) => name === "atlas");
  if (row?.status !== "down") throw new Error("atlas isn't down.");
  row.status = "up";
  expect(await previews()).toEqual(before);
});

test("alert history, and a container's logs without colors", async () => {
  expect((await call("list_alert_history")).history).toMatchObject([
    { type: "CPU", systemName: "boris", value: 91.5, resolvedAt: null },
    { type: "Status", resolvedAt: "2026-07-10T08:05:00.000Z" },
  ]);
  const input = { system: "boris", container: "caddy" };
  expect(await call("get_container_logs", { ...input, lines: 2 })).toEqual({
    system: "boris",
    container: "caddy",
    logs: `${BESZEL_LOG}\nlast line`,
    truncated: true,
  });
});

test.each([
  ["create_alert", { system: "boris", type: "Memory" }, "Send a threshold"],
  [
    "create_alert",
    { system: "boris", type: "Status", threshold: 3 },
    "has no threshold",
  ],
  ["create_alert", { system: "boris", type: "Fans" }, "type"],
  ["update_alert", { alert: "alert1" }, "Nothing to change"],
  ["update_alert", { alert: "nope", minutes: 5 }, "beszel_list_alerts"],
  [
    "create_quiet_hours",
    { start: "2099-01-01T00:00:00Z", end: "2099-01-02T00:00:00Z" },
    "Send a system or allSystems",
  ],
  [
    "create_quiet_hours",
    {
      system: "boris",
      start: "2099-01-02T00:00:00Z",
      end: "2099-01-01T00:00:00Z",
    },
    "after the start",
  ],
  ["delete_quiet_hours", { id: "nope" }, "beszel_list_quiet_hours"],
  ["add_system", { name: "boris", host: "192.0.2.31" }, "already"],
  ["add_system", { name: "x", host: "192.0.2.10" }, "as atlas"],
  ["add_system", { name: "x", host: "http://192.0.2.9/" }, "IP address"],
])("%s refuses %j", async (name, input, message) => {
  const before = structuredClone(hub.records);
  await expect(change(name, input)).rejects.toThrow(message);
  expect(hub.records).toEqual(before);
});

test("a user who may only read is told so", async () => {
  hub.state.readOnly = true;
  await expect(change("pause_system", { system: "boris" })).rejects.toThrow(
    "Beszel didn't let this user change that",
  );
});
