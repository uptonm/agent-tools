import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { openRequest, sealReply } from "@agent-tools/internal";
import { answer } from "../apps/cli/serve/answer";
import { loadApi } from "../apps/mcp/access/api-catalog";
import { change } from "../apps/mcp/access/permissions";
import { standard } from "../apps/mcp/access/presets";
import { unifi } from "../packages/unifi";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { startFakeUnifi, UNIFI_KEY } from "./fake-unifi";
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
  const shown = await callAs(await caller(), wifi.name, {
    siteId: "9a1b",
    wifiBroadcastId: "wifi-home",
  });
  expect(shown.isError).not.toBe(true);
  expect(shown.text).toContain("Home");
  expect(shown.text).not.toContain("never-show-this");
});

test("a write that would cut off the machine at home is refused there", async () => {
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
  const guest = generated.api.calls.find(
    (call) =>
      call.method === "POST" &&
      call.path === "/v1/sites/{siteId}/clients/{clientId}/actions",
  );
  // That call is already made by hand, so use ending guest access only if it exists.
  const cut = generated.api.calls.find(
    (call) =>
      call.method === "DELETE" &&
      call.path === "/v1/sites/{siteId}/devices/{deviceId}",
  );
  if (!cut) throw new Error("No UniFi device delete call.");
  const result = await callAs(await caller(), cut.name, {
    siteId: "9a1b",
    deviceId: "dev-switch",
    confirm: true,
  });
  expect(result.isError).toBe(true);
  expect(result.text).toContain("Agent Tools itself uses");
  expect(fake.changes).toEqual([]);
  expect(guest).toBeUndefined();
});
