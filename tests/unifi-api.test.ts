import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { openRequest, sealReply } from "@agent-tools/internal";
import { answer } from "../apps/cli/serve/answer";
import { loadApi } from "../apps/mcp/access/api-catalog";
import { change, settingOf } from "../apps/mcp/access/permissions";
import { standard } from "../apps/mcp/access/presets";
import { toolContext } from "../apps/mcp/calls/tool-context";
import { unifi } from "../packages/unifi";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { OWN_IP, startFakeUnifi, UNIFI_KEY } from "./fake-unifi";
import { callAs } from "./mcp-caller";

const generated = await loadApi(unifi);
if (!generated) throw new Error("UniFi API tools are missing.");

const fake = startFakeUnifi();
let stop: () => Promise<void>;
let app: {
  addAgent: typeof import("../apps/mcp/db/agents").addAgent;
  allowAgent: typeof import("../apps/mcp/db/agents").allowAgent;
  findAgent: typeof import("../apps/mcp/db/agents").findAgent;
  resetPermissions: typeof import("../apps/mcp/db/agents").resetPermissions;
  setToolList: typeof import("../apps/mcp/db/agents").setToolList;
  changeFields: typeof import("../apps/mcp/db/key-store").changeFields;
  findHomeBox: typeof import("../apps/mcp/db/home-box").findHomeBox;
  saveHomeBox: typeof import("../apps/mcp/db/home-box").saveHomeBox;
};
let agentId: string;
let token = "";
const PHONE = "aa:bb:cc:00:00:01";

const home = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    const opened = openRequest(token, await request.text());
    if (!opened) return Response.json({ refused: "token" }, { status: 401 });
    const reply = await answer(opened.ask, async () => [], [PHONE]);
    return new Response(
      sealReply(token, opened.id, { code: "test", ...reply }),
    );
  },
});

beforeAll(async () => {
  let database: Awaited<ReturnType<typeof startInProcess>>["database"];
  ({ database, stop } = await startInProcess());
  const agents = await import("../apps/mcp/db/agents");
  const { changeFields } = await import("../apps/mcp/db/key-store");
  const { findHomeBox, saveHomeBox } = await import("../apps/mcp/db/home-box");
  app = { ...agents, changeFields, findHomeBox, saveHomeBox };
  const machines = await database.query(
    "insert into machines (user_id, name, system, token_hash) values ($1, 'box', 'linux', 'hash') returning id",
    [OWNER],
  );
  await app.saveHomeBox(OWNER, {
    machineId: machines.rows[0].id,
    address: home.url.origin,
    ...{ accessId: "id", accessSecret: "secret", accessExpiresOn: null },
  });
  token = (await app.findHomeBox(OWNER))?.token ?? "";
  await app.changeFields(OWNER, "unifi", () => ({
    address: fake.address,
    apiKey: UNIFI_KEY,
  }));
  await app.addAgent(OWNER, {
    clientId: randomUUID(),
    name: "Muse",
    returnsTo: "https://agent.example",
  });
  const { rows } = await database.query("select id from agents");
  agentId = rows[0].id;
  await app.allowAgent(OWNER, agentId, standard());
  await app.setToolList(OWNER, agentId, "all");
}, 60_000);

afterAll(async () => {
  await stop();
  await home.stop(true);
  await fake.stop();
});

async function caller() {
  const agent = await app.findAgent(OWNER, agentId);
  if (!agent) throw new Error("Expected the test agent.");
  return agent;
}

test("UniFi API tools stay off, then run through the machine at home", async () => {
  const info = generated.api.calls.find(
    (call) => call.method === "GET" && call.path === "/v1/info",
  );
  if (!info) throw new Error("No UniFi info call.");
  expect((await callAs(await caller(), info.name, {})).isError).toBe(true);

  const allowed = change(
    standard(),
    ...generated.api.config.groups.map(
      ({ name }) =>
        ({
          group: name,
          setting: {
            reads: "allow",
            writes: "allow",
            upTo: generated.api.update,
          },
        }) as const,
    ),
  );
  await app.resetPermissions(OWNER, agentId, allowed);

  const success = await callAs(await caller(), info.name, {});
  expect(success.isError).not.toBe(true);
  expect(success.text).toContain("10.4.57");
  expect(success.text).not.toContain(UNIFI_KEY);

  const wifi = generated.api.calls.find(
    (call) => call.name === "unifi_api_get_wifi_broadcast_details",
  );
  if (!wifi) throw new Error("No Wi-Fi details call.");
  const tool = generated.byName.get(wifi.name);
  if (!tool) throw new Error("No Wi-Fi details tool.");
  const shown = JSON.stringify(
    await tool.run(
      {
        siteId: "9a1b",
        wifiBroadcastId: "wifi-home",
      },
      toolContext(OWNER, unifi),
    ),
  );
  expect(shown).toContain("Home");
  expect(shown).not.toContain("never-show-this");
});

const request = async (
  path: string,
  method: "DELETE" | "PATCH" | "PUT" = "DELETE",
  effect: "read" | "write" = "write",
  body?: object,
) => {
  const reply = await answer(
    {
      kind: "api",
      userId: OWNER,
      service: "unifi",
      saved: { apiKey: UNIFI_KEY, address: fake.address },
      path: `/v1/sites/9a1b/${path}`,
      method,
      query: "",
      effect,
      ...(body && { body: JSON.stringify(body) }),
    },
    async () => [],
    [PHONE, OWN_IP],
  );
  return reply.result;
};

test("the official network range protects the home address, while another network can be changed", async () => {
  expect(await request("networks/net-iot")).toMatchObject({
    error: { code: "not_allowed" },
  });
  expect(await request("networks/net-default")).toMatchObject({ ok: true });
  expect(fake.changes.splice(0)).toMatchObject([
    { path: expect.stringContaining("/networks/net-default") },
  ]);
});

test("serve follows every device uplink and checks mutations even when marked as reads", async () => {
  for (const id of ["dev-ap", "dev-switch", "dev-gateway"]) {
    expect(await request(`devices/${id}`, "DELETE", "read")).toMatchObject({
      error: {
        code: "not_allowed",
        message: expect.stringContaining("Agent Tools itself uses"),
      },
    });
  }
  expect(fake.changes).toEqual([]);
});

test("Wi-Fi and shared rule, zone, order and traffic-list changes can cut off Home Connection", async () => {
  for (const path of [
    "wifi/broadcasts/wifi-home",
    "acl-rules/rule",
    "acl-rules/ordering",
    "firewall/zones/zone-devices",
    "firewall/policies/ordering",
    "traffic-matching-lists/list",
  ]) {
    expect(await request(path, "PUT")).toMatchObject({
      error: { code: "not_allowed" },
    });
  }
  expect(
    await request("firewall/policies/rule", "PATCH", "write", {
      enabled: false,
    }),
  ).toMatchObject({ error: { code: "not_allowed" } });
  expect(fake.changes).toEqual([]);
});

test("a firewall rule that permits the machine's DNS can't be deleted, but its logging can change", async () => {
  expect(await request("firewall/policies/fp-dns")).toMatchObject({
    error: {
      code: "not_allowed",
      message: expect.stringContaining("Agent Tools itself uses"),
    },
  });
  expect(
    await request("firewall/policies/fp-dns", "PATCH", "write", {
      loggingEnabled: true,
    }),
  ).toMatchObject({ ok: true });
  expect(fake.changes.splice(0)).toMatchObject([
    { method: "PATCH", body: { loggingEnabled: true } },
  ]);
});

test("a truncated client page, absent uplink, malformed JSON or non-200 fails closed", async () => {
  const phone = {
    id: "client-phone",
    type: "WIRELESS",
    macAddress: PHONE,
    ipAddress: OWN_IP,
    access: { type: "DEFAULT" },
  };
  for (const get of [
    () =>
      Response.json({
        data: [{ ...phone, uplinkDeviceId: "dev-ap" }],
        offset: 0,
        limit: 1,
        count: 1,
        totalCount: 2,
      }),
    () =>
      Response.json({
        data: [phone],
        offset: 0,
        limit: 200,
        count: 1,
        totalCount: 1,
      }),
    () => new Response("invalid JSON"),
    () => Response.json({}, { status: 404 }),
  ]) {
    fake.controls.officialAnswer = (path) =>
      path === "clients" ? get() : undefined;
    try {
      expect(await request("devices/dev-switch")).toMatchObject({
        error: {
          code: "not_allowed",
          message: expect.stringContaining("enough information"),
        },
      });
    } finally {
      fake.controls.officialAnswer = undefined;
    }
  }
  expect(fake.changes).toEqual([]);
});

test("every sensitive UniFi group stays at Ask even if Allow was saved", () => {
  const names = ["firewall", "acl", "networks", "wifi", "devices", "traffic"];
  for (const name of names) {
    const group = `unifi/${name}`;
    const call = generated.api.calls.find(
      (call) => call.group === group && call.effect !== "read",
    );
    if (!call) throw new Error(`Expected a write in ${group}.`);
    const tool = generated.byName.get(call.name);
    if (!tool) throw new Error(`Expected ${call.name}.`);
    const allowed = change(standard(), {
      group,
      setting: { reads: "allow", writes: "allow", upTo: generated.api.update },
    });
    expect(settingOf(allowed, undefined, "writes", tool)).toBe("ask");
    expect(
      generated.api.config.groups.find(({ name }) => name === group)?.note,
    ).toContain("take your network offline");
  }
});
