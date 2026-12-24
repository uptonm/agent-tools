import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connectors } from "@agent-tools/catalog";
import type { Service, ToolEffect } from "@agent-tools/internal";
import { Client } from "pg";
import type { AgentCaller, Caller } from "../apps/mcp/auth/caller";
import { type Level, mayCall } from "../apps/mcp/may-call";
import { startPostgres } from "./postgres";

// What an agent may do, through the one function that runs tools, on a real Postgres.

const HOSTED_APP = join(import.meta.dir, "../apps/mcp");
const USER = "user_owner";

let folder: string;
let postgres: Awaited<ReturnType<typeof startPostgres>>;
let database: Client;
let app: Awaited<ReturnType<typeof loadApp>>;

/** After the settings are in place. */
async function loadApp() {
  const { callTool } = await import("../apps/mcp/call-tool");
  const agents = await import("../apps/mcp/db/agents");
  const { listCalls } = await import("../apps/mcp/db/activity");
  const { db } = await import("../apps/mcp/db/client");
  return { callTool, ...agents, listCalls, db };
}

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "agent-tools-agents-"));
  postgres = await startPostgres(folder);
  Object.assign(process.env, {
    DATABASE_URL: postgres.url,
    DATABASE_URL_UNPOOLED: postgres.url,
    KEY_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    OWNER_USER_ID: USER,
    CLERK_CLI_CLIENT_ID: "client",
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test",
    // A service without its app isn't offered to anyone.
    LINEAR_CLIENT_ID: "client",
    LINEAR_CLIENT_SECRET: "secret",
  });
  const { exitCode, stderr } = Bun.spawnSync(
    [process.execPath, "db/migrate.ts"],
    { cwd: HOSTED_APP, env: process.env },
  );
  if (exitCode !== 0) throw new Error(stderr.toString());
  database = new Client(postgres.url);
  await database.connect();
  app = await loadApp();
}, 60_000);

afterAll(async () => {
  await app.db().$client.end();
  database.on("error", () => {});
  await database.end();
  await postgres.stop();
  await rm(folder, { recursive: true });
});

/** A new agent, as the approval saves it. */
async function addAgent(userId = USER): Promise<string> {
  const { rows } = await database.query(
    "insert into agents (user_id, client_id, name, returns_to) values ($1, $2, 'Muse', 'https://agent.example/callback') returning id",
    [userId, randomBytes(8).toString("hex")],
  );
  return rows[0].id;
}

async function callerFor(agentId: string): Promise<AgentCaller> {
  const caller = await app.findAgent(USER, agentId);
  if (!caller) throw new Error("No such agent.");
  return caller;
}

/** Calls a tool with input it refuses, so a call that's allowed never reaches a service. */
async function errorOf(caller: Caller, name: string): Promise<string> {
  const result = await app.callTool(caller, name, { nope: "x".repeat(9) });
  return result.ok ? "ok" : result.error.code;
}

const agentWith = (service: Service, level?: Level): AgentCaller => ({
  kind: "agent",
  userId: USER,
  agentId: "agent",
  levels: new Map(level && [[service, level]]),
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
  const machine = { kind: "machine", userId: USER, machineId: "m" } as const;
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
  await app.setLevel(USER, id, "linear", "read");
  expect(await call("linear_get_issue")).toBe("invalid_input");
  expect(await call("linear_create_issue")).toBe("not_allowed");

  await app.setLevel(USER, id, "linear", "allow");
  expect(await call("linear_create_issue")).toBe("invalid_input");
  await app.setLevel(USER, id, "linear", "ask");
  expect(await call("linear_create_issue")).toBe("not_allowed");
  await app.setLevel(USER, id, "linear", "off");
  expect(await call("linear_get_issue")).toBe("not_allowed");

  await app.disconnectAgent(USER, id);
  expect(await app.findAgent(USER, id)).toBeUndefined();
  await app.setLevel(USER, id, "linear", "allow");
  const { rows } = await database.query(
    "select level from agent_levels where agent_id = $1",
    [id],
  );
  expect(rows).toEqual([{ level: "off" }]);
});

test("another user can't find, change or disconnect an agent", async () => {
  const id = await addAgent("user_other");
  expect(await app.findAgent(USER, id)).toBeUndefined();
  await app.setLevel(USER, id, "linear", "allow");
  await app.disconnectAgent(USER, id);
  expect(await app.findAgent("user_other", id)).toMatchObject({
    agentId: id,
    levels: new Map(),
  });
});

test("the log says which agent or machine made a call, refused ones too", async () => {
  const caller = await callerFor(await addAgent());
  await app.callTool(caller, "linear_create_issue", { title: "Hello" });
  const { rows } = await database.query(
    "insert into machines (user_id, name, system, token_hash) values ($1, 'laptop', 'linux', 'hash') returning id",
    [USER],
  );
  await errorOf(
    { kind: "machine", userId: USER, machineId: rows[0].id },
    "linear_get_issue",
  );

  expect((await app.listCalls(USER)).slice(0, 2)).toMatchObject([
    { machine: "laptop", agent: null, tool: "linear_get_issue" },
    {
      machine: null,
      agent: "Muse",
      agentReturnsTo: "https://agent.example/callback",
      tool: "linear_create_issue",
      errorMessage:
        "The owner doesn't let this agent use linear_create_issue. They can change that on the Agents page.",
    },
  ]);
});
