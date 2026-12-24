import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { connectors } from "@agent-tools/catalog";
import type { Service, ToolEffect } from "@agent-tools/internal";
import type { Pool } from "pg";
import type { AgentCaller, Caller } from "../apps/mcp/auth/caller";
import { type Level, mayCall } from "../apps/mcp/may-call";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";

// What an agent may do, through the one function that runs tools, on a real Postgres.

let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;

/** After the settings are in place. */
async function loadApp() {
  const { callTool } = await import("../apps/mcp/call-tool");
  const agents = await import("../apps/mcp/db/agents");
  const { listCalls } = await import("../apps/mcp/db/activity");
  return { callTool, ...agents, listCalls };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
}, 60_000);

afterAll(() => stop());

/** A new agent, as the approval saves it. */
async function addAgent(userId = OWNER): Promise<string> {
  const { rows } = await database.query(
    "insert into agents (user_id, client_id, name, returns_to) values ($1, $2, 'Muse', 'https://agent.example/callback') returning id",
    [userId, randomBytes(8).toString("hex")],
  );
  return rows[0].id;
}

async function callerFor(agentId: string): Promise<AgentCaller> {
  const caller = await app.findAgent(OWNER, agentId);
  if (!caller) throw new Error("No such agent.");
  return caller;
}

/** Calls a tool with input it refuses, so a call that's allowed never reaches a service. */
async function errorOf(caller: Caller, name: string): Promise<string> {
  const result = await app.callTool(caller, "mcp", name, {
    nope: "x".repeat(9),
  });
  return result.ok ? "ok" : result.error.code;
}

const agentWith = (service: Service, level?: Level): AgentCaller => ({
  kind: "agent",
  userId: OWNER,
  agentId: "agent",
  levels: new Map(level && [[service, level]]),
  toolList: "auto",
});

test.each([
  ["off", "refuse", "refuse"],
  ["read", "run", "refuse"],
  ["ask", "run", "ask"],
  ["allow", "run", "run"],
  // Such as a connector that was added after the approval.
  [undefined, "refuse", "refuse"],
  // What a newer version of the app saved, before a rollback.
  ["all" as Level, "refuse", "refuse"],
] as const)(
  "at %p, looking is %p and changing is %p",
  (level, look, change) => {
    const caller = agentWith("linear", level);
    const answerFor = (effect: ToolEffect) =>
      mayCall(caller, { service: "linear" }, { effect });
    expect(answerFor("read")).toBe(look);
    expect(answerFor("write")).toBe(change);
    expect(answerFor("destructive")).toBe(change);
  },
);

test("a level counts for its own service only, and never for a machine", () => {
  const other = agentWith("linear", "allow");
  expect(mayCall(other, { service: "github" }, { effect: "write" })).toBe(
    "refuse",
  );
  const machine = { kind: "machine", userId: OWNER, machineId: "m" } as const;
  for (const connector of connectors) {
    for (const tool of connector.tools) {
      expect(mayCall(machine, connector, tool)).toBe("run");
    }
  }
});

test("a changed level and a disconnect count from the next call", async () => {
  const id = await addAgent();
  const call = async (name: string) => errorOf(await callerFor(id), name);

  expect(await call("linear_get_issue")).toBe("not_allowed");
  await app.setLevel(OWNER, id, "linear", "read");
  expect(await call("linear_get_issue")).toBe("invalid_input");
  expect(await call("linear_create_issue")).toBe("not_allowed");

  await app.setLevel(OWNER, id, "linear", "allow");
  expect(await call("linear_create_issue")).toBe("invalid_input");
  // The owner isn't asked about a call that can't work.
  await app.setLevel(OWNER, id, "linear", "ask");
  expect(await call("linear_create_issue")).toBe("invalid_input");
  await app.setLevel(OWNER, id, "linear", "off");
  expect(await call("linear_get_issue")).toBe("not_allowed");

  await app.disconnectAgent(OWNER, id);
  expect(await app.findAgent(OWNER, id)).toBeUndefined();
  await app.setLevel(OWNER, id, "linear", "allow");
  const { rows } = await database.query(
    "select level from agent_levels where agent_id = $1",
    [id],
  );
  expect(rows).toEqual([{ level: "off" }]);
});

test("another user can't find, change or disconnect an agent", async () => {
  const id = await addAgent("user_other");
  expect(await app.findAgent(OWNER, id)).toBeUndefined();
  await app.setLevel(OWNER, id, "linear", "allow");
  await app.disconnectAgent(OWNER, id);
  expect(await app.findAgent("user_other", id)).toMatchObject({
    agentId: id,
    levels: new Map(),
  });
});

test("the log says which agent or machine made a call, refused ones too", async () => {
  const caller = await callerFor(await addAgent());
  await app.callTool(caller, "mcp", "linear_create_issue", { title: "Hello" });
  const { rows } = await database.query(
    "insert into machines (user_id, name, system, token_hash) values ($1, 'laptop', 'linux', 'hash') returning id",
    [OWNER],
  );
  const machineId = rows[0].id;
  await app.callTool(
    { kind: "machine", userId: OWNER, machineId },
    "cli",
    "linear_get_issue",
    {},
  );

  expect((await app.listCalls(OWNER)).slice(0, 2)).toMatchObject([
    { machine: "laptop", agent: null, via: "cli", tool: "linear_get_issue" },
    {
      machine: null,
      agent: "Muse",
      via: "mcp",
      agentReturnsTo: "https://agent.example/callback",
      tool: "linear_create_issue",
      errorMessage:
        "The owner doesn't let this agent use linear_create_issue. They can change that on the Agents page.",
    },
  ]);
});

test("the log finds the calls of one way behind any number of others", async () => {
  const agent = await callerFor(await addAgent());
  await database.query(
    `insert into activity (user_id, agent_id, via, tool, duration_ms, created_at)
     select $1, $2, 'mcp', 'newer', 1, now() + interval '1 hour' from generate_series(1, 150)`,
    [OWNER, agent.agentId],
  );
  // From before the way was saved.
  await database.query(
    "insert into activity (user_id, agent_id, tool, duration_ms) values ($1, $2, 'unknown', 1)",
    [OWNER, agent.agentId],
  );
  const toolsOf = async (via?: "cli" | "mcp") =>
    (await app.listCalls(OWNER, { via })).map(({ tool }) => tool);
  expect(await toolsOf("cli")).toEqual(["linear_get_issue"]);
  expect(await toolsOf("mcp")).toEqual(Array(100).fill("newer"));
  expect(await toolsOf()).toEqual(Array(100).fill("newer"));
  await database.query("delete from activity where tool = 'newer'");
  expect((await app.listCalls(OWNER))[0]).toMatchObject({
    tool: "unknown",
    via: null,
  });
  expect(await toolsOf("mcp")).not.toContain("unknown");
});
