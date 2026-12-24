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
  return tool.run(input, contextWith(fields));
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

test("every tool only reads, and takes the inputs home's commands took", async () => {
  expect(beszel.tools).toHaveLength(9);
  for (const { effect } of beszel.tools) expect(effect).toBe("read");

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
