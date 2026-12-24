import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { openRequest, sealReply } from "@agent-tools/internal";
import { answer } from "../apps/cli/serve/answer";
import { standard } from "../apps/mcp/access/presets";
import { startInProcess } from "./app-in-process";
import { columnsOf } from "./columns-of";
import { OWNER } from "./fake-clerk";
import { aMinuteLater, OWN_MAC, startFakeUnifi, UNIFI_KEY } from "./fake-unifi";
import { callAs } from "./mcp-caller";

// From an agent's question to the change at home, on a real Postgres, the code
// of `serve` and a fake UniFi. Between the two, life at home goes on.

const fake = startFakeUnifi();
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;
let agentId: string;
let token = "";

/** After the settings are in place. */
async function loadApp() {
  const agents = await import("../apps/mcp/db/agents");
  const decide = await import("../apps/mcp/approvals/decide");
  const { readRequest } = await import("../apps/mcp/db/approvals");
  const { changeFields } = await import("../apps/mcp/db/key-store");
  const { findHomeBox, saveHomeBox } = await import("../apps/mcp/db/home-box");
  return {
    ...{ ...agents, ...decide, readRequest },
    ...{ changeFields, findHomeBox, saveHomeBox },
  };
}

const home = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    const opened = openRequest(token, await request.text());
    if (!opened) return Response.json({ refused: "token" }, { status: 401 });
    const reply = await answer(opened.ask, async () => [], [OWN_MAC]);
    return new Response(
      sealReply(token, opened.id, { code: "test", ...reply }),
    );
  },
});

beforeAll(async () => {
  let database: Awaited<ReturnType<typeof startInProcess>>["database"];
  ({ database, stop } = await startInProcess());
  app = await loadApp();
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
  const returnsTo = "https://agent.example";
  await app.addAgent(OWNER, {
    clientId: randomUUID(),
    name: "Muse",
    returnsTo,
  });
  const { rows } = await database.query("select id from agents");
  agentId = rows[0].id;
  await app.allowAgent(OWNER, agentId, standard());
  await app.changePermissions(
    OWNER,
    agentId,
    ...columnsOf("unifi", "allow", "ask"),
  );
}, 60_000);

afterAll(async () => {
  await stop();
  await home.stop(true);
  await fake.stop();
});

async function call(name: string, input: object) {
  const caller = await app.findAgent(OWNER, agentId);
  if (!caller) throw new Error("No such agent.");
  return callAs(caller, name, input);
}

/** What an agent asks for, and what the owner is shown. */
async function ask(name: string, input: object) {
  const asked = await call(name, { ...input, confirm: true });
  expect(asked.text).toStartWith("approval_required:");
  const [id = ""] = asked.text.match(/[0-9a-f-]{36}/) ?? [];
  const request = await app.readRequest(OWNER, id);
  const shown = request && (await app.describeRequest(request));
  if (!shown) throw new Error("Nothing to approve.");
  return { id, shown, approve: () => app.approve(OWNER, id, shown.seen) };
}

const PORT = { device: "Rack Switch", port: 4 };

test.each([
  ["unifi_set_port_power", { ...PORT, power: "off" }],
  ["unifi_power_cycle_port", PORT],
  ["unifi_switch_wlan", { wlan: "Home", state: "off" }],
  ["unifi_change_wlan_password", { wlan: "Home", password: "New-Pass-42" }],
  ["unifi_restart_device", { device: "Hall AP" }],
  ["unifi_update_device", { device: "Hall AP" }],
  ["unifi_block_client", { client: "phone" }],
])(
  "%s still runs when clients come and go before the owner says yes",
  async (name, input) => {
    fake.reset();
    const { shown, approve } = await ask(name, input);
    expect(shown.preview).toStartWith("Now: ");
    expect(fake.changes).toEqual([]);
    // Somebody joins the Wi-Fi, and a port draws more power.
    fake.controls.lists = aMinuteLater({ phoneLeft: true });
    expect(await approve()).toMatchObject({
      status: "done",
      result: { ok: true },
    });
    expect(fake.changes).toHaveLength(1);
  },
);

test("it doesn't run when something else is there by then", async () => {
  fake.reset();
  // Not the one above: until the agent has that answer, it's still that request.
  const { approve } = await ask("unifi_restart_device", { device: "Console" });
  const later = aMinuteLater();
  fake.controls.lists = {
    ...later,
    "stat/device": later["stat/device"].map((device) => ({
      ...device,
      state: 0,
    })),
  };
  expect(await approve()).toEqual({ status: "changed" });
  expect(fake.changes).toEqual([]);
});

test("a call that waits doesn't also run when the agent repeats it after the tool went to Allow", async () => {
  fake.reset();
  const name = "unifi_reconnect_client";
  const input = { client: "phone", confirm: true };
  const { id, approve } = await ask(name, input);
  await app.changePermissions(OWNER, agentId, { tool: name, setting: "allow" });

  const early = await call(name, input);
  expect(early.text).toStartWith("approval_required: The owner has to approve");
  expect(early.text).toContain(id);
  expect(fake.changes).toEqual([]);

  expect(await approve()).toMatchObject({ status: "done" });
  expect(fake.changes).toHaveLength(1);
  const late = await call(name, input);
  expect(late.text).toStartWith("approval_required: You sent this same call");
  expect(fake.changes).toHaveLength(1);

  // Once the agent has the answer, it's a new call, and that runs at once.
  const answer = await call("get_approval_result", { request: id });
  expect(answer.isError).toBeFalsy();
  expect((await call(name, input)).isError).toBeFalsy();
  expect(fake.changes).toHaveLength(2);
});
