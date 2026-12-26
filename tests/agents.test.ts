import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { catalog, connectors } from "@agent-tools/catalog";
import {
  type Column,
  type Connector,
  columnOf,
  defineTool,
  partsOf,
  type Setting,
} from "@agent-tools/internal";
import type { Pool } from "pg";
import { z } from "zod";
import { mayCall, mayHear } from "../apps/mcp/access/may-call";
import {
  type Change,
  change,
  NOTHING,
  type Permissions,
} from "../apps/mcp/access/permissions";
import { standard } from "../apps/mcp/access/presets";
import type { AgentCaller, Caller } from "../apps/mcp/auth/caller";
import { startInProcess } from "./app-in-process";
import { ASKED_ON_ALLOW } from "./asked-on-allow";
import { columnsOf, inShort } from "./columns-of";
import { OWNER } from "./fake-clerk";
import { forAgents } from "./for-agents";

// What an agent may do, through the one function that runs tools, on a real Postgres.

let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;

/** After the settings are in place. */
async function loadApp() {
  const { callTool } = await import("../apps/mcp/calls/call-tool");
  const agents = await import("../apps/mcp/db/agents");
  const { listCalls } = await import("../apps/mcp/db/activity");
  return { callTool, ...agents, listCalls };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
}, 60_000);

afterAll(() => stop());

/** An agent that the owner allowed, with everything off. */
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

const agentWith = (permissions: Permissions): AgentCaller => ({
  kind: "agent",
  userId: OWNER,
  agentId: "agent",
  isWaiting: false,
  isPaused: false,
  permissions,
  toolList: "auto",
});

const SETTINGS = [
  ["off", "refuse"],
  ["ask", "ask"],
  ["allow", "run"],
] as const;

const everyTool = connectors.flatMap((connector) =>
  partsOf(connector).flatMap((part) =>
    part.tools.map((tool) => ({ connector, part: part.id, tool })),
  ),
);

test("without a setting, every tool is off, also of a connector that came later", () => {
  for (const { connector, tool } of everyTool) {
    expect(mayCall(agentWith(NOTHING), connector, tool)).toBe("refuse");
  }
});

test.each([...SETTINGS])(
  "a column on %p is %p for the tools that follow it",
  (setting, verdict) => {
    for (const { id, tools } of connectors.flatMap(partsOf)) {
      for (const column of ["reads", "writes"] as const) {
        const agent = agentWith(change(NOTHING, { part: id, column, setting }));
        const its = tools.filter((tool) => columnOf(tool) === column);
        for (const { connector, tool } of everyTool) {
          const expected =
            its.includes(tool) && !tool.startsOff ? verdict : "refuse";
          const answer = mayCall(agent, connector, tool);
          expect([tool.name, answer]).toEqual([tool.name, expected]);
        }
      }
    }
  },
);

test("a tool's own setting counts before its column's, whatever that is, and only for that tool", () => {
  for (const { connector, part, tool } of everyTool) {
    for (const [own, verdict] of SETTINGS) {
      for (const [setting, others] of SETTINGS) {
        const both: Change[] = (["reads", "writes"] as const).map((column) => ({
          part,
          column,
          setting,
        }));
        const agent = agentWith(
          change(NOTHING, { tool: tool.name, setting: own }, ...both),
        );
        expect(mayCall(agent, connector, tool)).toBe(verdict);
        const other = connector.tools.find(
          (each) =>
            each !== tool &&
            everyTool.some((one) => one.tool === each && one.part === part),
        );
        if (other) expect(mayCall(agent, connector, other)).toBe(others);
      }
    }
  }
});

test("a tool that's put back follows its column again", () => {
  const place = { part: "linear", column: "writes" } as const;
  const set = change(
    NOTHING,
    { ...place, setting: "allow" },
    { tool: "linear_delete_issue", setting: "off" },
  );
  expect(inShort(set)).toEqual({
    linear: "off/allow",
    linear_delete_issue: "off",
  });
  const back = change(set, {
    tool: "linear_delete_issue",
    setting: undefined,
  });
  expect(inShort(back)).toEqual({ linear: "off/allow" });
});

test("nothing holds back a machine or lets in an agent that waits", () => {
  const machine = { kind: "machine", userId: OWNER, machineId: "m" } as const;
  const all = change(
    NOTHING,
    ...connectors.flatMap(({ service }) =>
      columnsOf(service, "allow", "allow"),
    ),
  );
  const waiting = { ...agentWith(all), isWaiting: true };
  for (const { connector, tool } of everyTool) {
    expect(mayCall(machine, connector, tool)).toBe("run");
    expect(mayHear(machine, connector, tool)).toBe(true);
    expect(mayCall(waiting, connector, tool)).toBe("refuse");
  }
});

test("a write tells what's there only to an agent that every read next to it answers at once", () => {
  for (const { id, tools } of forAgents.flatMap(partsOf)) {
    const connector = connectors.find((each) =>
      each.tools.some(({ name }) => name === tools[0]?.name),
    );
    const write = tools.find(({ effect }) => effect !== "read");
    const reads = tools.filter(({ effect }) => effect === "read");
    if (!connector) throw new Error(`${id} has no connector.`);
    if (!write) {
      expect(id).toBe("t3-code");
      continue;
    }
    const hears = (...changes: Change[]) =>
      mayHear(agentWith(change(NOTHING, ...changes)), connector, write);
    const at = (column: Column, setting: Setting) =>
      ({ part: id, column, setting }) as const;
    expect(hears(at("reads", "allow"))).toBe(true);
    expect(hears(at("writes", "allow"))).toBe(false);
    expect(hears(at("reads", "ask"), at("writes", "allow"))).toBe(false);
    for (const { name } of reads) {
      const isOut = (["off", "ask"] as const).map((setting) =>
        hears(at("reads", "allow"), { tool: name, setting }),
      );
      expect([name, ...isOut]).toEqual([name, false, false]);
    }
  }
});

test("a connector without a default doesn't build, and neither does a change without its careful words", () => {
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
  const read = defineTool({
    name: "linear_peek",
    description: "",
    effect: "read",
    careful: "Shows a lot",
    input: z.strictObject({}),
    run: async () => ({}),
  });
  expect(read.careful).toBe("Shows a lot");
});

test("every tool belongs to one connector, and only Google counts as three", () => {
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
 * the owner's alone, the home without its locks, covers and whatever could
 * reach them, and what plays there. In a connector that starts on Allow, a new
 * tool runs without asking from its first day, also for agents that are already
 * in. So look at each new line here: `startOnAsk` keeps one out for new agents.
 */
const WITHOUT_ASKING = [
  "assistant_activate_scene",
  "assistant_add_todo_item",
  "assistant_control_climate",
  "assistant_control_light",
  "assistant_control_switch",
  "assistant_create_calendar_event",
  "assistant_remove_todo_item",
  "assistant_send_notification",
  "assistant_set_helper",
  "assistant_set_state",
  "assistant_switch_automation",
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
  "linear_unlink_issues",
  "linear_update_comment",
  "linear_update_document",
  "linear_update_issue",
  "linear_update_project",
];

/** Where nothing asks, because the owner expects music on Allow to play. */
const NEVER_ASK = ["sonos", "spotify"];

test("a new agent asks before every change that isn't in the list", () => {
  const agent = agentWith(standard());
  const runs = connectors.flatMap((connector) =>
    connector.tools.filter(
      (tool) =>
        tool.effect !== "read" && mayCall(agent, connector, tool) === "run",
    ),
  );
  const ofMusic = catalog.filter(
    ({ name, effect }) =>
      effect !== "read" && NEVER_ASK.includes(name.split("_")[0] ?? ""),
  );
  expect(runs.map(({ name }) => name).sort()).toEqual(
    [...WITHOUT_ASKING, ...ofMusic.map(({ name }) => name)].sort(),
  );
});

/**
 * The changes with nothing to be careful about. Whoever adds a tool that
 * changes something has to put it here, or give it its few words.
 */
const WITHOUT_WORDS = [
  "assistant_add_todo_item",
  "assistant_control_light",
  "assistant_update_todo_item",
  "beszel_create_alert",
  "beszel_rename_system",
  "beszel_resume_system",
  "cloudflare_set_development_mode",
  "discord_add_reaction",
  "discord_remove_reaction",
  "github_create_branch",
  "github_create_issue",
  "github_create_pr",
  "github_label_issue",
  "github_update_issue",
  "github_update_pr",
  "github_write_file",
  "google_drive_copy_file",
  "google_drive_create_doc",
  "google_drive_create_folder",
  "google_drive_create_sheet",
  "google_drive_upload_file",
  "google_gmail_create_draft",
  "google_gmail_create_label",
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
  "spotify_add_to_queue",
  "spotify_create_playlist",
  "spotify_move_playback",
  "spotify_pause",
  "spotify_play",
  "spotify_save",
  "spotify_set_volume",
  "spotify_skip_next",
  "spotify_skip_previous",
  "unifi_locate_device",
  "unifi_rename_device",
  "unifi_set_device_light",
  "uptime-kuma_resume_monitor",
];

const changes = catalog.filter(({ effect }) => effect !== "read");

test("every change says why to be careful with it, or is in the list of those that don't", () => {
  const without = changes.filter(({ careful }) => !careful);
  expect(without.map(({ name }) => name).sort()).toEqual(WITHOUT_WORDS);
  for (const { name, careful } of changes) {
    if (!careful) continue;
    const words = careful.split(" ").length;
    expect({ name, careful, isShort: words <= 5 }).toEqual({
      ...{ name, careful, isShort: true },
    });
    expect(careful).toMatch(/^[A-Z][^.]+$/);
  }
});

test("what asked each time before still has its words", () => {
  const silent = changes.filter(
    ({ name, careful }) => ASKED_ON_ALLOW.has(name) && !careful,
  );
  expect(silent.map(({ name }) => name)).toEqual([]);
});

/** Verbs of what can't be undone, reaches others, costs money, goes live, or lets somebody in. */
const SERIOUS =
  /_(delete|purge|send|reply|forward|merge|promote|redeploy|roll_back|unlock|open|authorize|block|unblock|pause_project|transfer|publish|invite|share|buy|pay|trash|revoke)(_|$)/;

test("what deletes, sends, pays, opens or goes live has careful words", () => {
  const without = changes.filter(
    ({ name, careful }) => SERIOUS.test(name) && !careful,
  );
  expect(without.map(({ name }) => name)).toEqual([]);
});

test("what a connector names to start on Ask is a change that it has", () => {
  for (const { id, tools, startOnAsk = [] } of connectors.flatMap(partsOf)) {
    const names = tools
      .filter(({ effect }) => effect !== "read")
      .map(({ name }) => name);
    for (const name of startOnAsk) {
      expect([id, names.includes(name) && name]).toEqual([id, name]);
    }
  }
});

test("a read has no action or preview, and every change says what it does", () => {
  const looks = catalog.filter(({ effect }) => effect === "read");
  expect(looks.length).toBeGreaterThan(100);
  for (const { name, hasPreview, actionOf } of looks) {
    expect({ name, hasPreview, actionOf }).toEqual({
      name,
      hasPreview: false,
      actionOf: undefined,
    });
  }
  expect(changes.filter(({ actionOf }) => !actionOf)).toEqual([]);
});

test("a changed setting and a disconnect count from the next call", async () => {
  const id = await addAgent();
  const call = async (name: string) => errorOf(await callerFor(id), name);

  const set = (reads: Setting, writes: Setting, ...more: Change[]) =>
    app.changePermissions(
      OWNER,
      id,
      ...columnsOf("linear", reads, writes),
      ...more,
    );

  expect(await call("linear_get_issue")).toBe("not_allowed");
  await set("allow", "off");
  expect(await call("linear_get_issue")).toBe("invalid_input");
  expect(await call("linear_create_issue")).toBe("not_allowed");

  await set("allow", "allow");
  expect(await call("linear_create_issue")).toBe("invalid_input");
  // The owner isn't asked about a call that can't work.
  await set("ask", "ask");
  expect(await call("linear_get_issue")).toBe("invalid_input");
  expect(await call("linear_create_issue")).toBe("invalid_input");
  await set("allow", "allow", { tool: "linear_get_issue", setting: "off" });
  expect(await call("linear_get_issue")).toBe("not_allowed");
  expect(await call("linear_list_teams")).toBe("invalid_input");
  // The column changes, and the tool stays as it is.
  await set("ask", "off");
  expect(await call("linear_get_issue")).toBe("not_allowed");
  expect(await call("linear_create_issue")).toBe("not_allowed");

  await app.disconnectAgent(OWNER, id);
  expect(await app.findAgent(OWNER, id)).toBeUndefined();
  await set("allow", "allow");
  const { rows } = await database.query(
    "select reads, writes from agent_columns where agent_id = $1 and part = 'linear'",
    [id],
  );
  expect(rows).toEqual([{ reads: "ask", writes: "off" }]);
});

test("another user can't find, change or disconnect an agent", async () => {
  const id = await addAgent("user_other");
  expect(await app.findAgent(OWNER, id)).toBeUndefined();
  await app.changePermissions(
    OWNER,
    id,
    ...columnsOf("linear", "allow", "allow"),
  );
  await app.disconnectAgent(OWNER, id);
  expect(await app.findAgent("user_other", id)).toMatchObject({
    agentId: id,
    permissions: NOTHING,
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
