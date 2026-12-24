import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { catalog, connectors } from "@agent-tools/catalog";
import {
  type Connector,
  defineTool,
  type Level,
  partsOf,
  type Service,
} from "@agent-tools/internal";
import type { Pool } from "pg";
import { z } from "zod";
import type { AgentCaller, Caller } from "../apps/mcp/auth/caller";
import { mayCall } from "../apps/mcp/may-call";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { levelsOf } from "./part-levels";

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

/** An agent that the owner allowed, without any level. */
async function addAgent(userId = OWNER): Promise<string> {
  const { rows } = await database.query(
    "insert into agents (user_id, client_id, name, returns_to, allowed_at) values ($1, $2, 'Muse', 'https://agent.example/callback', now()) returning id",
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
  isWaiting: false,
  isPaused: false,
  levels: new Map(level && levelsOf(service, level)),
  toolList: "auto",
});

const LEVELS = [
  ["off", "refuse", "refuse", "refuse"],
  ["read", "run", "refuse", "refuse"],
  ["ask", "run", "ask", "ask"],
  ["allow", "run", "run", "ask"],
  // Such as a connector that was added after the approval.
  [undefined, "refuse", "refuse", "refuse"],
  // What a newer version of the app saved, before a rollback.
  ["all" as Level, "refuse", "refuse", "refuse"],
] as const;

test.each(LEVELS)(
  "at %p, looking is %p, changing is %p, and a change that always asks is %p",
  (level, look, change, risky) => {
    for (const connector of connectors) {
      const caller = agentWith(connector.service, level);
      for (const tool of connector.tools) {
        const changing = tool.alwaysAsks ? risky : change;
        const expected = tool.effect === "read" ? look : changing;
        const answer = mayCall(caller, connector, tool);
        expect([tool.name, answer]).toEqual([tool.name, expected]);
      }
    }
  },
);

test("a level counts for its own connector only, and never for a machine", () => {
  const machine = { kind: "machine", userId: OWNER, machineId: "m" } as const;
  const parts = connectors.flatMap(partsOf);
  for (const { id } of parts) {
    const caller: AgentCaller = {
      ...agentWith("linear"),
      levels: new Map([[id, "allow"]]),
    };
    const usable = connectors.flatMap((connector) =>
      connector.tools.filter(
        (tool) => mayCall(caller, connector, tool) !== "refuse",
      ),
    );
    const its = parts.find((part) => part.id === id)?.tools ?? [];
    expect(usable.map(({ name }) => name).sort()).toEqual(
      its.map(({ name }) => name).sort(),
    );
  }
  for (const connector of connectors) {
    for (const tool of connector.tools) {
      expect(mayCall(machine, connector, tool)).toBe("run");
    }
  }
});

test("a connector without a default doesn't build, and neither does a change that doesn't say if it always asks", () => {
  const [connector] = connectors;
  if (!connector) throw new Error("There are no connectors.");
  const { access: _, ...withoutDefault } = connector;
  // @ts-expect-error: `bun run check:code` fails once this is allowed.
  const incomplete: Connector = withoutDefault;
  expect(incomplete.access).toBeUndefined();
  // @ts-expect-error: the same.
  defineTool({
    name: "linear_forget_it",
    description: "",
    effect: "write",
    input: z.strictObject({}),
    action: () => "do something",
    run: async () => ({}),
  });
  // @ts-expect-error: looking never asks.
  defineTool({
    name: "linear_peek",
    description: "",
    effect: "read",
    alwaysAsks: true,
    input: z.strictObject({}),
    run: async () => ({}),
  });
});

test("every tool has one level, and only Google's have three", () => {
  const several = connectors.filter(({ access }) => typeof access !== "string");
  expect(several.map(({ service }) => service)).toEqual(["google"]);
  const parts = connectors.flatMap(partsOf);
  expect(new Set(parts.map(({ id }) => id)).size).toBe(parts.length);
  for (const connector of connectors) {
    const names = partsOf(connector).flatMap(({ id, tools }) => {
      expect(id.split("/")[0]).toBe(connector.service);
      return tools.map(({ name }) => name);
    });
    expect(names.sort()).toEqual(
      connector.tools.map(({ name }) => name).sort(),
    );
  }
});

/**
 * All that a new agent changes without asking: issues in a workspace that's
 * the owner's alone, lights, and what the speakers play. In a connector that
 * starts at `allow`, a new tool runs without asking from its first day, also for
 * agents that are already in. So it always asks, unless it's as harmless as these.
 */
const WITHOUT_ASKING = [
  "assistant_add_todo_item",
  "assistant_control_light",
  "assistant_update_todo_item",
  "linear_archive_issue",
  "linear_attach_link",
  "linear_comment_on_issue",
  "linear_create_document",
  "linear_create_issue",
  "linear_create_label",
  "linear_create_project",
  "linear_link_issues",
  "linear_restore_issue",
  "linear_update_document",
  "linear_update_issue",
  "linear_update_project",
  "sonos_clear_queue",
  "sonos_enable_alarm",
  "sonos_group_all_rooms",
  "sonos_join_group",
  "sonos_leave_group",
  "sonos_pause",
  "sonos_play",
  "sonos_play_favorite",
  "sonos_play_line_in",
  "sonos_play_next",
  "sonos_play_playlist",
  "sonos_play_previous",
  "sonos_remove_from_queue",
  "sonos_save_queue",
  "sonos_seek",
  "sonos_set_eq",
  "sonos_set_group_mute",
  "sonos_set_group_volume",
  "sonos_set_mute",
  "sonos_set_play_mode",
  "sonos_set_sleep_timer",
  "sonos_set_volume",
  "sonos_ungroup_all_rooms",
];

test("a new agent asks before every change that is not harmless and easy to undo", () => {
  const levels = new Map(
    connectors.flatMap(partsOf).map(({ id, startsWith }) => [id, startsWith]),
  );
  const agent: AgentCaller = { ...agentWith("linear"), levels };
  const runs = connectors.flatMap((connector) =>
    connector.tools.filter(
      (tool) =>
        tool.effect !== "read" && mayCall(agent, connector, tool) === "run",
    ),
  );
  expect(runs.map(({ name }) => name).sort()).toEqual(WITHOUT_ASKING);
});

/** Verbs of what can't be undone, reaches others, costs money, goes live, or lets somebody in. */
const SERIOUS =
  /_(delete|purge|send|reply|forward|merge|promote|redeploy|roll_back|unlock|open|authorize|block|unblock|pause_project|transfer|publish|invite|share|buy|pay|trash|revoke)(_|$)/;

/** The one that doesn't, because the owner said so on December 24, 2026. At `ask` it does. */
const SERIOUS_WITHOUT_ASKING = ["github_merge_pr"];

test("what deletes, sends, pays, opens or goes live always asks", () => {
  const without = catalog.filter(
    ({ name, effect, alwaysAsks }) =>
      effect !== "read" && SERIOUS.test(name) && !alwaysAsks,
  );
  expect(without.map(({ name }) => name)).toEqual(SERIOUS_WITHOUT_ASKING);
});

/** What an agent with GitHub on `allow` does without asking: the work on code, up to a merge. */
const GITHUB_WITHOUT_ASKING = [
  "github_assign_issue",
  "github_comment_on_issue",
  "github_comment_on_pr",
  "github_create_branch",
  "github_create_issue",
  "github_create_pr",
  "github_label_issue",
  "github_merge_pr",
  "github_rerun_workflow",
  "github_review_pr",
  "github_update_issue",
  "github_update_pr",
  // It asks for a file that goes straight onto the default branch.
  "github_write_file",
];

test("on allow, work on code doesn't ask, and what's left of GitHub does", () => {
  const changes = catalog.filter(
    ({ name, effect }) => name.startsWith("github_") && effect !== "read",
  );
  const [asks, runs] = [true, false].map((always) =>
    changes
      .filter(({ alwaysAsks }) => alwaysAsks === always)
      .map(({ name }) => name)
      .sort(),
  );
  expect(runs).toEqual(GITHUB_WITHOUT_ASKING);
  expect(asks).toEqual([
    "github_cancel_workflow",
    "github_create_release",
    "github_delete_branch",
    "github_start_workflow",
  ]);
});

test("looking never asks, whatever it shows, and every change says what it does", () => {
  const looks = catalog.filter(({ effect }) => effect === "read");
  expect(looks.length).toBeGreaterThan(100);
  for (const { name, alwaysAsks, hasPreview, actionOf } of looks) {
    expect({ name, alwaysAsks, hasPreview, actionOf }).toEqual({
      ...{ name, alwaysAsks: false, hasPreview: false },
      actionOf: undefined,
    });
  }
  const silent = catalog.filter(
    ({ effect, actionOf }) => effect !== "read" && !actionOf,
  );
  expect(silent).toEqual([]);
});

test("a changed level and a disconnect count from the next call", async () => {
  const id = await addAgent();
  const call = async (name: string) => errorOf(await callerFor(id), name);

  expect(await call("linear_get_issue")).toBe("not_allowed");
  await app.setLevels(OWNER, id, [["linear", "read"]]);
  expect(await call("linear_get_issue")).toBe("invalid_input");
  expect(await call("linear_create_issue")).toBe("not_allowed");

  await app.setLevels(OWNER, id, [["linear", "allow"]]);
  expect(await call("linear_create_issue")).toBe("invalid_input");
  // The owner isn't asked about a call that can't work.
  await app.setLevels(OWNER, id, [["linear", "ask"]]);
  expect(await call("linear_create_issue")).toBe("invalid_input");
  await app.setLevels(OWNER, id, [["linear", "off"]]);
  expect(await call("linear_get_issue")).toBe("not_allowed");

  await app.disconnectAgent(OWNER, id);
  expect(await app.findAgent(OWNER, id)).toBeUndefined();
  await app.setLevels(OWNER, id, [["linear", "allow"]]);
  const { rows } = await database.query(
    "select level from agent_part_levels where agent_id = $1 and part = 'linear'",
    [id],
  );
  expect(rows).toEqual([{ level: "off" }]);
});

test("another user can't find, change or disconnect an agent", async () => {
  const id = await addAgent("user_other");
  expect(await app.findAgent(OWNER, id)).toBeUndefined();
  await app.setLevels(OWNER, id, [["linear", "allow"]]);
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
        "The owner doesn't let this agent use linear_create_issue. They can change that at https://tools.example.com/agents.",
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
