import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { catalog, connectors } from "@agent-tools/catalog";
import type { Pool } from "pg";
import { change, NOTHING } from "../apps/mcp/access/permissions";
import { standard } from "../apps/mcp/access/presets";
import type { Caller } from "../apps/mcp/auth/caller";
import { describeFewTools } from "../apps/mcp/calls/few-tools";
import { findTools } from "../apps/mcp/calls/find-tools";
import { startInProcess } from "./app-in-process";
import { columnsOf } from "./columns-of";
import { OWNER } from "./fake-clerk";
import { FAKE_KEY } from "./fake-linear";
import { callAs, connectAs } from "./mcp-caller";

// The two tools that stand in for many, through a real MCP client, on a real Postgres.

const FEW = ["find_tools", "call_tool"];
/** With the one for the answer to a call that had to be approved. */
const FEW_AND_ANSWER = ["get_approval_result", ...FEW];

let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;
let machineId: string;
let agentId: string;

/** After the settings are in place. */
async function loadApp() {
  const agents = await import("../apps/mcp/db/agents");
  const { changeFields } = await import("../apps/mcp/db/key-store");
  const { saveHomeBox } = await import("../apps/mcp/db/home-box");
  const { listCalls } = await import("../apps/mcp/db/activity");
  return { ...agents, changeFields, saveHomeBox, listCalls };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
  const { rows } = await database.query(
    "insert into machines (user_id, name, system, token_hash) values ($1, 'box', 'linux', 'hash') returning id",
    [OWNER],
  );
  machineId = rows[0].id;
  // Linear has few tools and UniFi has many. Nothing here ever calls the box.
  await app.changeFields(OWNER, "linear", () => ({ apiKey: FAKE_KEY }));
  await app.saveHomeBox(OWNER, {
    machineId,
    address: "https://box.example",
    accessId: "id",
    accessSecret: "secret",
    accessExpiresOn: null,
  });
  await app.changeFields(OWNER, "unifi", () => ({
    address: "https://192.0.2.1",
    apiKey: "key",
  }));
}, 60_000);

afterAll(() => stop());

beforeEach(async () => {
  const clientId = randomUUID();
  await app.addAgent(OWNER, {
    clientId,
    name: "Muse",
    returnsTo: "https://agent.example",
  });
  const { rows } = await database.query(
    "select id from agents where client_id = $1",
    [clientId],
  );
  agentId = rows[0].id;
  await app.allowAgent(OWNER, agentId, standard());
  // Many tools, and none of them has to be approved.
  await app.resetPermissions(
    OWNER,
    agentId,
    change(
      NOTHING,
      ...columnsOf("linear", "allow", "off"),
      ...columnsOf("unifi", "allow", "off"),
      ...columnsOf("sonos", "allow", "off"),
    ),
  );
});

/** Every request finds out what the caller may do right now. */
async function callerNow() {
  const caller = await app.findAgent(OWNER, agentId);
  if (!caller) throw new Error("No such agent.");
  return caller;
}

const connect = async (as?: Caller) => connectAs(as ?? (await callerNow()));

async function listNames(as?: Caller) {
  const { tools } = await (await connect(as)).listTools();
  return tools.map(({ name }) => name);
}

const call = async (name: string, input?: object, as?: Caller) =>
  callAs(as ?? (await callerNow()), name, input);

const through = (name: string, input?: object) =>
  call("call_tool", { name, input });

async function find(query: string): Promise<string[]> {
  const { isError, text } = await call("find_tools", { query });
  if (isError) throw new Error(text);
  const { tools, otherNames } = JSON.parse(text);
  return [...tools.map(({ name }: { name: string }) => name), ...otherNames];
}

const namesOf = (service: string) =>
  catalog
    .filter(({ name }) => name.startsWith(`${service}_`))
    .map(({ name }) => name);

test("an agent with many tools gets two, unless the owner says otherwise", async () => {
  expect(await listNames()).toEqual(FEW_AND_ANSWER);

  await app.setToolList(OWNER, agentId, "all");
  expect((await listNames()).length).toBeGreaterThan(50);

  await app.setToolList(OWNER, agentId, "auto");
  await app.changePermissions(
    OWNER,
    agentId,
    ...columnsOf("unifi", "off", "off"),
  );
  const few = await listNames();
  expect(few).toContain("linear_list_teams");
  expect(few).not.toContain("find_tools");
  // Whatever is on Ask: a service can ask the owner by itself.
  expect(few).toContain("get_approval_result");

  await app.setToolList(OWNER, agentId, "search");
  expect(await listNames()).toEqual(FEW_AND_ANSWER);
});

test("it only finds what it may call", async () => {
  expect(await find("create an issue in Linear")).not.toContain(
    "linear_create_issue",
  );
  await app.changePermissions(
    OWNER,
    agentId,
    ...columnsOf("linear", "allow", "allow"),
  );
  expect((await find("create an issue in Linear"))[0]).toBe(
    "linear_create_issue",
  );

  await app.changePermissions(
    OWNER,
    agentId,
    ...columnsOf("linear", "off", "off"),
  );
  await expect(find("linear_create_issue")).rejects.toThrow("not_found:");
  const { tools } = await (await connect()).listTools();
  const finder = tools.find(({ name }) => name === "find_tools");
  expect(finder?.description).toContain("UniFi (");
  expect(finder?.description).not.toContain("Linear (");
  // Google isn't connected, and Linear is off. Sonos needs nothing but the box.
  await expect(find("gmail")).rejects.toThrow(
    "not_found: No tool fits that. Try other words, or one of these: UniFi, Sonos.",
  );
});

test("an agent that may use nothing is told so", async () => {
  await app.setToolList(OWNER, agentId, "search");
  await app.resetPermissions(OWNER, agentId, NOTHING);
  const { tools } = await (await connect()).listTools();
  const why =
    "The owner doesn't let this agent use any tool. They can change that at https://tools.example.com/agents.";
  expect(tools[0]?.description).toContain(why);
  await expect(find("wifi")).rejects.toThrow(`not_allowed: ${why}`);
});

test.each([
  [["unifi"], "UniFi", "unifi_"],
  [["unifi"], "unifi network", "unifi_"],
  [["linear"], "Linear", "linear_"],
  // The other one is called UniFi Protect.
  [["unifi", "protect"], "UniFi", "unifi_"],
  [["unifi", "protect"], "UniFi Protect", "protect_"],
])("with only %p, %p finds tools of %s", (services, query, prefix) => {
  const few = connectors.filter(({ service }) => services.includes(service));
  const { tools, others, notShown } = findTools(few, query);
  expect(tools[0]?.name).toStartWith(prefix);
  // Every tool fits, and the agent hears about each one that isn't named.
  const count = few.flatMap((connector) => connector.tools).length;
  expect(tools.length + others.length + notShown).toBe(count);
});

test("what it finds comes with everything a call needs", async () => {
  const { text } = await call("find_tools", { query: "linear_list_issues" });
  const [found] = JSON.parse(text).tools;
  const tool = catalog.find(({ name }) => name === "linear_list_issues");
  expect(found).toEqual({
    name: "linear_list_issues",
    description: tool?.description,
    inputSchema: JSON.parse(JSON.stringify(tool?.inputSchema)),
    annotations: { readOnlyHint: true, destructiveHint: false },
  });

  await app.changePermissions(
    OWNER,
    agentId,
    ...columnsOf("linear", "allow", "allow"),
  );
  const query = { query: "linear_update_issue" };
  const [change] = JSON.parse((await call("find_tools", query)).text).tools;
  expect(change.annotations.destructiveHint).toBe(true);
});

test("a call through call_tool has the same checks, answer and log as a direct one", async () => {
  await app.changePermissions(
    OWNER,
    agentId,
    ...columnsOf("unifi", "allow", "allow"),
  );
  const lastCall = async () => {
    const [last] = await app.listCalls(OWNER);
    return { ...last, id: null, createdAt: null, durationMs: null };
  };
  for (const [name, input] of [
    ["linear_list_teams", {}],
    ["linear_get_issue", {}],
    ["linear_create_issue", { title: "x", team: "ENG", confirm: true }],
    ["unifi_restart_device", { device: "ap" }],
    ["linear_nothing", {}],
    ["find_nothing", { secret: "never in the log" }],
  ] as const) {
    const direct = await call(name, input);
    const directLog = await lastCall();
    expect(await through(name, input)).toEqual(direct);
    expect(await lastCall()).toEqual(directLog);
    expect(directLog).toMatchObject({ tool: name, via: "mcp" });
  }
  expect((await through("linear_list_teams")).isError).toBe(false);
  expect((await through("linear_create_issue")).text).toStartWith(
    "not_allowed:",
  );

  await app.disconnectAgent(OWNER, agentId);
  expect(await app.findAgent(OWNER, agentId)).toBeUndefined();
});

test("a call that names no tool, or puts its input in the wrong place, says so", async () => {
  expect((await call("call_tool")).text).toStartWith("invalid_input:");
  const misplaced = await call("call_tool", {
    name: "linear_get_issue",
    issue: "ENG-1",
  });
  expect(misplaced.text).toMatch(/^invalid_input:.*"issue"/s);
  expect((await call("find_tools")).text).toStartWith("invalid_input:");
});

test("an agent that has to ask can ask, and get the answer", async () => {
  await app.changePermissions(
    OWNER,
    agentId,
    ...columnsOf("linear", "allow", "ask"),
  );
  expect(await listNames()).toEqual(FEW_AND_ANSWER);
  const asked = await through("linear_comment_on_issue", {
    issue: "ENG-18",
    body: "Hello",
    confirm: true,
  });
  expect(asked.text).toStartWith("approval_required:");
  const [request] = asked.text.match(/[0-9a-f-]{36}/) ?? [];
  const answer = await call("get_approval_result", { request });
  expect(answer.text).toContain('"waiting"');
  expect(await through("get_approval_result", { request })).toEqual(answer);
});

test("call_tool is marked as harmless only while everything behind it is", async () => {
  const marks = async () => {
    const { tools } = await (await connect()).listTools();
    return tools.find(({ name }) => name === "call_tool")?.annotations;
  };
  expect(await marks()).toEqual({ readOnlyHint: true, destructiveHint: false });
  await app.changePermissions(
    OWNER,
    agentId,
    ...columnsOf("linear", "allow", "allow"),
  );
  expect(await marks()).toEqual({ readOnlyHint: false, destructiveHint: true });
});

test("a machine still gets every tool, and neither of the two", async () => {
  const machine = { kind: "machine", userId: OWNER, machineId } as const;
  const names = await listNames(machine);
  expect(names).toEqual(expect.arrayContaining(namesOf("unifi")));
  expect(names).not.toContain("find_tools");
  for (const name of FEW) {
    expect((await call(name, { query: "x" }, machine)).text).toStartWith(
      "invalid_input: No such tool.",
    );
  }
});

test("the two stay small, however much is behind them", () => {
  const few = describeFewTools(connectors, "");
  expect(JSON.stringify(few).length).toBeLessThan(2_500);
  // OpenAI refuses longer ones.
  for (const { description } of few) {
    expect(description.length).toBeLessThanOrEqual(1_024);
  }
});

test.each([
  ["what's on my calendar tomorrow", "google_calendar_get_agenda"],
  ["list my open issues", "linear_list_my_issues"],
  ["pause the music in the living room", "sonos_pause"],
  ["set the thermostat to 20 degrees", "assistant_control_climate"],
  ["take a picture with the camera", "protect_take_snapshot"],
  ["guest Wi-Fi voucher", "unifi_create_vouchers"],
  ["check CI status of a pull request", "github_get_pr_checks"],
  ["add a DNS record", "cloudflare_create_dns_record"],
  ["is any disk about to fail", "beszel_get_disk_health"],
  ["sonos_set_eq", "sonos_set_eq"],
  ["who rang the doorbell", "protect_list_events"],
])("among all tools, %p finds %s", (query, name) => {
  const { tools } = findTools(connectors, query);
  expect(tools.map((tool) => tool.name)).toContain(name);
});
