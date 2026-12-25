import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { connectors } from "@agent-tools/catalog";
import { partsOf, type Setting } from "@agent-tools/internal";
import type { Pool } from "pg";
import { change, NOTHING } from "../apps/mcp/access/permissions";
import { standard } from "../apps/mcp/access/presets";
import type { AgentCaller } from "../apps/mcp/auth/caller";
import { toolboxes } from "../apps/mcp/toolboxes";
import { startInProcess } from "./app-in-process";
import { columnsOf, inShort } from "./columns-of";
import { OWNER } from "./fake-clerk";
import { FAKE_BOT_TOKEN, FAKE_GUILD, GENERAL } from "./fake-discord";
import { FAKE_KEY } from "./fake-linear";
import { callAs, connectAs } from "./mcp-caller";

// From its sign-in to the owner's press, and what it may do then. On a real Postgres.

const WAITS = "not_allowed: The owner hasn't allowed this agent yet";
/** All that's saved about what an agent may do. */
const TABLES = [
  "agent_columns",
  "agent_tools",
  "agent_part_levels",
  "agent_levels",
];
const COMMENT = { issue: "ENG-18", body: "Hello", confirm: true };

let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;

/** After the settings are in place. */
async function loadApp() {
  const agents = await import("../apps/mcp/db/agents");
  const { mayCall } = await import("../apps/mcp/access/may-call");
  const { callTool } = await import("../apps/mcp/calls/call-tool");
  const { changeFields } = await import("../apps/mcp/db/key-store");
  const requests = await import("../apps/mcp/db/approvals");
  const { approve, describeRequest } = await import(
    "../apps/mcp/approvals/decide"
  );
  return {
    ...agents,
    ...requests,
    approve,
    describeRequest,
    mayCall,
    callTool,
    changeFields,
  };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
  // One that starts with every change allowed, and one that starts to ask.
  await app.changeFields(OWNER, "linear", () => ({ apiKey: FAKE_KEY }));
  await app.changeFields(OWNER, "discord", () => ({
    botToken: FAKE_BOT_TOKEN,
    guildId: FAKE_GUILD,
  }));
}, 60_000);

afterAll(() => stop());

/** An agent that the owner just approved at Clerk, and nowhere else. */
async function signIn(name = "Muse"): Promise<string> {
  const clientId = randomUUID();
  const returnsTo = "https://agent.example";
  await app.addAgent(OWNER, { clientId, name, returnsTo });
  const { rows } = await database.query(
    "select id from agents where client_id = $1",
    [clientId],
  );
  return rows[0].id;
}

async function callerFor(id: string): Promise<AgentCaller> {
  const caller = await app.findAgent(OWNER, id);
  if (!caller) throw new Error("No such agent.");
  return caller;
}

async function signInAndAllow() {
  const id = await signIn();
  await app.allowAgent(OWNER, id, standard());
  return id;
}

const listFor = async (caller: AgentCaller) =>
  (await (await connectAs(caller)).listTools()).tools;

test("an agent that waits gets nothing, in every way it can call", async () => {
  const caller = await callerFor(await signIn());
  expect(caller).toMatchObject({ isWaiting: true, permissions: NOTHING });
  for (const connector of connectors) {
    for (const tool of connector.tools) {
      expect(app.mayCall(caller, connector, tool)).toBe("refuse");
      // Not even with permissions, if some were ever saved for it by mistake.
      const permissions = change(
        NOTHING,
        ...columnsOf(connector.service, "allow", "allow"),
      );
      const mistaken = { ...caller, permissions };
      expect(app.mayCall(mistaken, connector, tool)).toBe("refuse");
    }
  }

  const client = await connectAs(caller);
  expect(client.getInstructions()).toContain(
    "https://tools.example.com/agents",
  );
  const { tools } = await client.listTools();
  expect(tools.map(({ name }) => name)).toEqual([
    "get_approval_result",
    "find_tools",
    "call_tool",
  ]);
  expect(tools[1]?.description).toContain("https://tools.example.com/agents");
  expect(JSON.stringify(tools)).not.toContain("Linear");

  for (const [name, input] of [
    ["linear_list_teams", {}],
    ["linear_comment_on_issue", COMMENT],
    // The same for a service that isn't set up here, and for no tool at all.
    ["cloudflare_list_zones", {}],
    ["no_such_tool", {}],
    ["find_tools", { query: "teams" }],
    ["call_tool", { name: "linear_list_teams" }],
    ["call_tool", { name: "no_such_tool" }],
    ["call_tool", { name: "linear_comment_on_issue", input: COMMENT }],
    ["call_tool", { name: "find_tools", input: { query: "teams" } }],
    ["get_approval_result", { request: randomUUID() }],
  ] as const) {
    const { isError, text } = await callAs(caller, name, input);
    expect({ name, isError }).toEqual({ name, isError: true });
    expect(text).toStartWith(WAITS);
  }
  expect(await app.listRequests(OWNER, ["waiting"])).toEqual([]);
});

test("the list an agent got while it waited still fits after the press", async () => {
  const id = await signIn();
  const kept = new Map(
    (await listFor(await callerFor(id))).map((tool) => [tool.name, tool]),
  );
  // Or a client that keeps this wouldn't ask its user before a change.
  expect(kept.get("call_tool")?.annotations).toEqual({
    readOnlyHint: false,
    destructiveHint: true,
  });
  await app.allowAgent(OWNER, id, standard());
  const call = async (name: string, input: object) => {
    expect([...kept.keys()]).toContain(name);
    return callAs(await callerFor(id), name, input);
  };

  const found = await call("find_tools", { query: "comment on an issue" });
  expect(found.text).toContain('"name":"linear_comment_on_issue"');
  const changed = await call("call_tool", {
    name: "linear_comment_on_issue",
    input: COMMENT,
  });
  expect(changed.isError).toBe(false);

  const asked = await call("call_tool", {
    name: "discord_send_message",
    input: { channelId: GENERAL, text: "Hello", confirm: true },
  });
  expect(asked.text).toStartWith("approval_required:");
  const [request = ""] = asked.text.match(/[0-9a-f-]{36}/) ?? [];
  const saved = await app.readRequest(OWNER, request);
  const shown = saved && (await app.describeRequest(saved));
  expect(await app.approve(OWNER, request, shown?.seen ?? "")).toHaveProperty(
    "result.ok",
    true,
  );
  const answer = await call("get_approval_result", { request });
  expect(answer.isError).toBe(false);
});

test("an agent that waits can't be given anything but the way in", async () => {
  const id = await signIn();
  await app.changePermissions(
    OWNER,
    id,
    ...columnsOf("linear", "allow", "allow"),
  );
  await app.resetPermissions(OWNER, id, standard());
  await app.allowAgent("user_other", id, standard());
  expect(await callerFor(id)).toMatchObject({
    isWaiting: true,
    permissions: NOTHING,
  });
  for (const table of TABLES) {
    const { rows } = await database.query(
      `select 1 from ${table} where agent_id = $1`,
      [id],
    );
    expect(rows).toEqual([]);
  }
});

test("one press gives what the first preset has, for every app, connected or not", async () => {
  const { isWaiting, permissions } = await callerFor(await signInAndAllow());
  expect(isWaiting).toBe(false);
  expect(inShort(permissions)).toEqual(inShort(standard()));
  expect([...permissions.columns.keys()].sort()).toEqual(
    toolboxes
      .flatMap(partsOf)
      .map(({ id }) => id)
      .sort(),
  );
});

test("a new agent starts as the owner decided", () => {
  const starting = (setting: Setting) =>
    connectors
      .flatMap(partsOf)
      .filter(({ startsWith }) => startsWith === setting)
      .map(({ id }) => id)
      .sort();
  expect(starting("allow")).toEqual([
    "assistant",
    "linear",
    "sonos",
    "spotify",
  ]);
  expect(starting("off")).toEqual(["google/drive", "google/gmail", "protect"]);
});

test("an app counts from the moment it's connected, and can't be used before", async () => {
  const id = await signInAndAllow();
  await app.setToolList(OWNER, id, "all");
  const vercelTools = async () =>
    (await listFor(await callerFor(id))).filter(({ name }) =>
      name.startsWith("vercel_"),
    );
  expect(await vercelTools()).toEqual([]);
  // On Ask, on Allow, and one that's on Ask by itself.
  for (const [name, input] of [
    ["unifi_list_devices", {}],
    ["assistant_control_light", { light: "x", action: "on", confirm: true }],
    ["assistant_run_script", { script: "x", confirm: true }],
  ] as const) {
    const { text } = await callAs(await callerFor(id), name, input);
    expect(text).toStartWith("missing_key:");
  }
  expect(await app.listRequests(OWNER, ["waiting"])).toEqual([]);

  await app.changeFields(OWNER, "vercel", () => ({ token: "t", team: "t" }));
  try {
    expect((await vercelTools()).length).toBeGreaterThan(0);
  } finally {
    await database.query(
      "delete from connector_fields where service = 'vercel'",
    );
  }
});

test("an app that a later version brings is off until the owner says otherwise", async () => {
  const id = await signInAndAllow();
  // As if it wasn't in the catalog at the press.
  await database.query(
    "delete from agent_columns where agent_id = $1 and part = 'discord'",
    [id],
  );
  const read = async () => {
    const { permissions } = await callerFor(id);
    return permissions.columns.get("discord");
  };
  expect(await read()).toBeUndefined();
  const { text } = await callAs(
    await callerFor(id),
    "discord_list_channels",
    {},
  );
  expect(text).toStartWith("not_allowed:");
  // Saving something else, or a late press, doesn't turn it on.
  await app.changePermissions(
    OWNER,
    id,
    ...columnsOf("linear", "allow", "off"),
  );
  await app.allowAgent(OWNER, id, standard());
  expect(await read()).toEqual({ reads: "off", writes: "off" });
  await app.resetPermissions(OWNER, id, standard());
  expect(await read()).toEqual({ reads: "allow", writes: "ask" });
});

test("a new agent can't bury the owner in requests, whatever it asks for and how", async () => {
  const [id, other] = [await signInAndAllow(), await signInAndAllow()];
  await app.changePermissions(
    OWNER,
    id,
    ...columnsOf("linear", "allow", "ask"),
  );
  const caller = await callerFor(id);
  const calls = Array.from({ length: 12 }, (_, number) => [
    [
      "discord_send_message",
      { channelId: GENERAL, text: `Number ${number}`, confirm: true },
    ],
    ["linear_comment_on_issue", { ...COMMENT, body: `Number ${number}` }],
  ]).flat() as [string, object][];
  const answers = await Promise.all(
    calls.map(([name, input], number) =>
      number % 3 === 0
        ? callAs(caller, "call_tool", { name, input })
        : callAs(caller, name, input),
    ),
  );
  const count = (code: string) =>
    answers.filter(({ text }) => text.startsWith(`${code}:`)).length;
  expect(count("approval_required")).toBe(10);
  expect(count("rate_limited")).toBe(14);
  const waiting = async () =>
    (await app.listRequests(OWNER, ["waiting"])).map(({ agentId }) => agentId);
  expect(await waiting()).toEqual(Array(10).fill(id));

  // Each agent has its own limit.
  const [name, input] = calls[0] ?? ["", {}];
  const asked = await callAs(await callerFor(other), name, input);
  expect(asked.text).toStartWith("approval_required:");
  expect(await waiting()).toHaveLength(11);
  for (const agentId of [id, other]) await app.disconnectAgent(OWNER, agentId);
});

test("two presses count once, and a late one changes nothing", async () => {
  const id = await signIn();
  await Promise.all([
    app.allowAgent(OWNER, id, standard()),
    app.allowAgent(OWNER, id, standard()),
  ]);
  const allowedAt = async () =>
    (await database.query("select allowed_at from agents where id = $1", [id]))
      .rows[0].allowed_at;
  const first = await allowedAt();
  expect(first).toBeInstanceOf(Date);
  await app.changePermissions(OWNER, id, ...columnsOf("linear", "off", "off"));
  await app.allowAgent(OWNER, id, standard());
  const { permissions } = await callerFor(id);
  expect(permissions.columns.get("linear")).toEqual({
    reads: "off",
    writes: "off",
  });
  expect(await allowedAt()).toEqual(first);
});

test("a disconnected agent doesn't come back as one that waits", async () => {
  for (const id of [await signIn(), await signInAndAllow()]) {
    const { rows } = await database.query(
      "select client_id from agents where id = $1",
      [id],
    );
    const clientId = rows[0].client_id;
    await app.disconnectAgent(OWNER, id);
    // It signs in again, and the owner approves it at Clerk again.
    await app.addAgent(OWNER, {
      clientId,
      name: "Muse",
      returnsTo: "https://agent.example",
    });
    expect(await app.seeAgent(OWNER, clientId)).toBe("disconnected");
    await app.allowAgent(OWNER, id, standard());
    expect(await callerFor(id)).toMatchObject({ isWaiting: false });
  }
});

test("the list has what an agent may use, and says which ones ask", async () => {
  const id = await signInAndAllow();
  await app.setToolList(OWNER, id, "all");
  const services = ["linear", "discord"] as const;
  const both = (reads: Setting, writes: Setting) =>
    services.flatMap((each) => columnsOf(each, reads, writes));
  const ways = {
    standard: standard(),
    off: change(NOTHING, ...both("off", "off")),
    reads: change(NOTHING, ...both("allow", "off")),
    writes: change(NOTHING, ...both("off", "ask")),
    asks: change(NOTHING, ...both("ask", "ask")),
    allow: change(NOTHING, ...both("allow", "allow")),
    tools: change(
      NOTHING,
      ...both("allow", "ask"),
      { tool: "linear_list_teams", setting: "ask" },
      { tool: "linear_create_issue", setting: "allow" },
      { tool: "discord_send_message", setting: "off" },
    ),
  };
  for (const [way, permissions] of Object.entries(ways)) {
    await app.resetPermissions(OWNER, id, permissions);
    const caller = await callerFor(id);
    const listed = (await listFor(caller))
      .filter(({ name }) => name !== "get_approval_result")
      .map(({ name, description = "" }) => [
        name,
        description.endsWith(
          "The owner has to approve each call before it runs.",
        )
          ? "ask"
          : "run",
      ]);
    // The others have settings too, but aren't connected.
    const connected = connectors.filter(({ service }) =>
      services.some((each) => each === service),
    );
    const verdicts = connected.flatMap((connector) =>
      connector.tools.map((tool) => [
        tool.name,
        app.mayCall(caller, connector, tool),
      ]),
    );
    const usable = verdicts.filter(([, verdict]) => verdict !== "refuse");
    expect({ way, listed }).toEqual({ way, listed: usable });
    if (way === "off") expect(listed).toEqual([]);
    const names = (await listFor(caller)).map(({ name }) => name);
    // With any tool at all: a service can ask the owner itself.
    expect(names.includes("get_approval_result")).toBe(usable.length > 0);
  }
});

test("back to a preset ends what it refuses, and only that", async () => {
  await app.changeFields(OWNER, "protect", () => ({
    address: "https://192.0.2.1",
    username: "agent",
    password: "a password",
  }));
  const id = await signInAndAllow();
  await app.changePermissions(
    OWNER,
    id,
    ...columnsOf("protect", "allow", "ask"),
  );
  const caller = await callerFor(id);
  await callAs(caller, "protect_turn_on_light", { light: "x", confirm: true });
  await callAs(caller, "discord_send_message", {
    channelId: GENERAL,
    text: "Hello",
    confirm: true,
  });
  const waiting = async () =>
    (await app.listRequests(OWNER, ["waiting"])).map(({ tool }) => tool);
  expect((await waiting()).sort()).toEqual([
    "discord_send_message",
    "protect_turn_on_light",
  ]);
  await app.resetPermissions(OWNER, id, standard());
  expect(await waiting()).toEqual(["discord_send_message"]);
});

test("no more than twenty agents wait, and the oldest ones make room", async () => {
  await database.query(
    "update agents set disconnected_at = now() where allowed_at is null",
  );
  const [allowed, turnedAway] = [await signInAndAllow(), await signIn()];
  await app.disconnectAgent(OWNER, turnedAway);
  const ids: string[] = [];
  for (let number = 0; number < 23; number++) {
    const id = await signIn(`Number ${number}`);
    ids.push(id);
    if (number === 0) {
      // As the version before this one leaves an agent that came while it served.
      await database.query(
        "insert into agent_levels (agent_id, service, level) values ($1, 'linear', 'ask')",
        [id],
      );
      const { rows } = await database.query(
        "insert into approvals (id, user_id, agent_id, service, tool, digest, connection, status) values (gen_random_uuid(), $1, $2, 'linear', 'linear_create_issue', 'x', 'x', 'denied') returning id",
        [OWNER, id],
      );
      await database.query(
        "insert into activity (user_id, agent_id, tool, duration_ms, approval_id) values ($1, $2, 'linear_create_issue', 1, $3)",
        [OWNER, id, rows[0].id],
      );
    }
    await callAs(await callerFor(id), "linear_list_teams").catch(() => {});
  }
  const agents = await app.listAgents(OWNER);
  const waiting = agents.filter(
    ({ allowedAt, disconnectedAt }) => !allowedAt && !disconnectedAt,
  );
  expect(waiting.map(({ id }) => id).sort()).toEqual(ids.slice(3).sort());
  for (const id of [allowed, turnedAway]) {
    expect(agents.some((agent) => agent.id === id)).toBe(true);
  }
});

test("machines don't change: every tool runs, and none says it asks", async () => {
  const { rows } = await database.query(
    "insert into machines (user_id, name, system, token_hash) values ($1, 'laptop', 'linux', 'hash') returning id",
    [OWNER],
  );
  const machine = {
    kind: "machine",
    userId: OWNER,
    machineId: rows[0].id,
  } as const;
  const { tools } = await (await connectAs(machine)).listTools();
  const descriptions = new Map(
    toolboxes
      .flatMap(({ tools }) => tools)
      .map(({ name, description }) => [name, description]),
  );
  expect(tools.length).toBeGreaterThan(5);
  for (const { name, description } of tools) {
    expect(description).toBe(descriptions.get(name));
  }
  // An agent starts with it on Ask.
  const sent = await app.callTool(machine, "cli", "discord_send_message", {
    channelId: GENERAL,
    text: "From a machine",
    confirm: true,
  });
  expect(sent.ok).toBe(true);
});
