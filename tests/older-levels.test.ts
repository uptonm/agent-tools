import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { connectors } from "@agent-tools/catalog";
import {
  columnOf,
  type PartId,
  partsOf,
  type Service,
  type Setting,
  type Tool,
} from "@agent-tools/internal";
import type { Pool } from "pg";
import {
  type Level,
  levelOfPart,
  levelWithoutParts,
} from "../apps/mcp/access/older-levels";
import {
  change,
  NOTHING,
  type Permissions,
  settingOf,
} from "../apps/mcp/access/permissions";
import { ownToolboxes } from "../apps/mcp/toolboxes";
import { startInProcess } from "./app-in-process";
import { ASKED_ON_ALLOW } from "./asked-on-allow";
import { OWN_PARTS } from "./every-part";
import { OWNER } from "./fake-clerk";
import { forAgents } from "./for-agents";

// Every tool has a setting of its own now. The version before had one level for
// each connector, with three for Google, and the first ones had one for each
// app. What they saved is read here, and a rollback reads what this one saves.
// On a real Postgres. Nobody may get more on the way, except in Sonos and
// Spotify, where the owner chose Allow and was asked anyway.

const MIGRATIONS = join(import.meta.dir, "../apps/mcp/db/migrations");
const LEVELS: readonly Level[] = ["off", "read", "ask", "allow"];
const SETTINGS: readonly Setting[] = ["off", "ask", "allow"];
const NEVER_ASK: readonly Service[] = ["sonos", "spotify"];

let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;

/** After the settings are in place. */
async function loadApp() {
  const agents = await import("../apps/mcp/db/agents");
  const presets = await import("../apps/mcp/db/presets");
  const { fillIn, firstPresets } = await import("../apps/mcp/access/presets");
  return { ...agents, ...presets, fillIn, firstPresets };
}

/** The rule of the first versions, as it was. */
function firstRule(level: Level | undefined, { effect }: Tool): Setting {
  if (level === "allow") return "allow";
  if (effect === "read") {
    return level === "ask" || level === "read" ? "allow" : "off";
  }
  return level === "ask" ? "ask" : "off";
}

/** The rule of the version before this one, as it was. */
function lastRule(level: Level | undefined, tool: Tool): Setting {
  const setting = firstRule(level, tool);
  return setting === "allow" && ASKED_ON_ALLOW.has(tool.name) ? "ask" : setting;
}

const isMore = (one: Setting, other: Setting) =>
  SETTINGS.indexOf(one) > SETTINGS.indexOf(other);

// Clerk and T3 Code first offered agent tools after the old levels were retired.
const parts = forAgents
  .filter(({ service }) => service !== "clerk" && service !== "t3-code")
  .flatMap((connector) =>
    partsOf(connector).map((part) => ({ connector, part })),
  );
const NEWER_PARTS: readonly PartId[] = [
  "clerk",
  "t3-code",
  ...OWN_PARTS,
  "graphite",
  "tts",
];
const everyTool = parts.flatMap(({ connector, part }) =>
  part.tools.map((tool) => ({ connector, part, tool })),
);

const now = (permissions: Permissions, part: PartId, tool: Tool) =>
  settingOf(permissions, part, columnOf(tool), tool);

/** Every migration in its order, and `atTools` right before the one that brings a setting for each tool. */
async function migrate(atTools: () => Promise<void>) {
  const journal = Bun.file(join(MIGRATIONS, "meta/_journal.json"));
  const { entries }: { entries: { tag: string }[] } = await journal.json();
  for (const { tag } of entries) {
    if (tag.endsWith("_permissions_per_tool")) await atTools();
    await database.query(await Bun.file(join(MIGRATIONS, `${tag}.sql`)).text());
  }
}

/** As the first versions saved it, and as the ones after them still did. */
async function saveFirstLevel(agentId: string, service: Service, level: Level) {
  await database.query(
    "insert into agent_levels (agent_id, service, level) values ($1, $2, $3) on conflict (agent_id, service) do update set level = $3",
    [agentId, service, level],
  );
}

/** As the version before this one saved it. */
async function saveLastLevel(
  agentId: string,
  part: PartId,
  level: Level,
  firstLevel: Level,
) {
  await database.query(
    "insert into agent_part_levels (agent_id, part, level, service_level) values ($1, $2, $3, $4) on conflict (agent_id, part) do update set level = $3, service_level = $4",
    [agentId, part, level, firstLevel],
  );
}

async function addAgent() {
  const { rows } = await database.query(
    "insert into agents (user_id, client_id, name, returns_to, allowed_at) values ($1, $2, 'Muse', 'https://agent.example', now()) returning id",
    [OWNER, randomUUID()],
  );
  return String(rows[0].id);
}

/** Agents and presets from before, by what they had everywhere. */
const agentsBefore = new Map<Level, string>();
const presetsBefore = new Map<Level, string>();
/** An agent on Allow, whose levels the first version lowered to Look since. */
let lowered: string;
/** One without anything saved. */
let empty: string;
/** One as the owner has it: music, the home and the cameras on Allow, and all others on Look. */
let claude: string;

const ON_ALLOW: readonly Service[] = [
  "sonos",
  "spotify",
  "assistant",
  "protect",
];

/** The four presets as the version before gave them. What they don't name was saved as off. */
const GIVEN: readonly {
  name: string;
  about: string;
  levels: Partial<Record<PartId, Level>>;
}[] = [
  {
    name: "Standard",
    about: "Most agents",
    levels: {
      ...{ github: "ask", vercel: "ask", cloudflare: "ask", unifi: "ask" },
      ...{ discord: "ask", beszel: "ask", "uptime-kuma": "ask" },
      ...{ "google/calendar": "ask", spotify: "ask" },
      ...{ linear: "allow", assistant: "allow", sonos: "allow" },
    },
  },
  {
    name: "Look only",
    about: "Trying one out",
    levels: {
      ...{ github: "read", linear: "read" },
      ...{ vercel: "read", cloudflare: "read" },
    },
  },
  {
    name: "Assistant",
    about: "Mail, calendar, home",
    levels: {
      ...{ "google/gmail": "ask", "google/calendar": "ask" },
      ...{ "google/drive": "ask", assistant: "allow", sonos: "allow" },
    },
  },
  {
    name: "Builder",
    about: "Code and projects",
    levels: {
      ...{ github: "ask", vercel: "ask", linear: "ask", cloudflare: "ask" },
    },
  },
];

/** What the owner changed in each of them, for one who did. */
const CHANGED = GIVEN.map((preset) => {
  const { name, levels } = preset;
  if (name === "Standard") return { ...preset, name: "My standard" };
  if (name === "Assistant") return { ...preset, about: "Mail and home" };
  const more: Level = name === "Builder" ? "read" : "ask";
  return { ...preset, levels: { ...levels, unifi: more } };
});

const KEPT = "user_kept_the_presets";
const CHANGED_THEM = "user_changed_the_presets";

async function savePresets(userId: string, presets: typeof GIVEN) {
  for (const [index, { name, about, levels }] of presets.entries()) {
    const all = parts.map(({ part }) => [part.id, levels[part.id] ?? "off"]);
    await database.query(
      "insert into presets (user_id, name, about, levels, created_at) values ($1, $2, $3, $4, now() + $5 * interval '1 second')",
      [userId, name, about, Object.fromEntries(all), index],
    );
  }
}

async function saveWhatWas() {
  for (const level of LEVELS) {
    const id = await addAgent();
    agentsBefore.set(level, id);
    for (const { connector, part } of parts) {
      // It saved no more than it gave itself, and Allow didn't ask for all.
      const first = level === "allow" ? "ask" : level;
      await saveFirstLevel(id, connector.service, first);
      await saveLastLevel(id, part.id, level, first);
    }
    const levels = Object.fromEntries(
      parts.map(({ part }) => [part.id, level]),
    );
    const { rows } = await database.query(
      "insert into presets (user_id, name, about, levels) values ($1, $2, '', $3) returning id",
      [OWNER, level, levels],
    );
    presetsBefore.set(level, String(rows[0].id));
  }
  lowered = await addAgent();
  for (const { connector, part } of parts) {
    await saveLastLevel(lowered, part.id, "allow", "ask");
    await saveFirstLevel(lowered, connector.service, "read");
  }
  empty = await addAgent();
  claude = await addAgent();
  for (const { connector, part } of parts) {
    const level = ON_ALLOW.includes(connector.service) ? "allow" : "read";
    const first = level === "allow" ? "ask" : level;
    await saveFirstLevel(claude, connector.service, first);
    await saveLastLevel(claude, part.id, level, first);
  }
  await savePresets(KEPT, GIVEN);
  await savePresets(CHANGED_THEM, CHANGED);
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
  // Once more, with what was there before.
  await database.query("drop schema public cascade; create schema public");
  await migrate(saveWhatWas);
}, 60_000);

afterAll(() => stop());

async function permissionsOf(agentId: string): Promise<Permissions> {
  const agent = await app.findAgent(OWNER, agentId);
  if (!agent) throw new Error("No such agent.");
  return agent.permissions;
}

/** What someone who had this level everywhere has now. */
function expectSame(permissions: Permissions, level: Level) {
  for (const { connector, part, tool } of everyTool) {
    const setting = now(permissions, part.id, tool);
    const expected = NEVER_ASK.includes(connector.service)
      ? firstRule(level, tool)
      : lastRule(level, tool);
    expect([tool.name, setting]).toEqual([tool.name, expected]);
  }
  for (const { service, tools } of ownToolboxes) {
    for (const tool of tools) {
      const setting = now(permissions, service, tool);
      expect([tool.name, setting]).toEqual([tool.name, "off"]);
    }
  }
}

test.each([...LEVELS])("an agent that had %p has the same", async (level) => {
  expectSame(await permissionsOf(agentsBefore.get(level) ?? ""), level);
});

test.each([...LEVELS])("a preset that had %p has the same", async (level) => {
  const id = presetsBefore.get(level) ?? "";
  const preset = await app.findPreset(OWNER, id);
  if (!preset) throw new Error("No such preset.");
  expectSame(preset.permissions, level);
  // Permission rows added after this preset are off in it.
  expect(preset.newer).toEqual(NEWER_PARTS);
});

test("what always asked is set to Ask by itself where the rest is on Allow, and nowhere else", async () => {
  const { tools } = await permissionsOf(agentsBefore.get("allow") ?? "");
  const expected = everyTool
    .filter(({ connector }) => !NEVER_ASK.includes(connector.service))
    .map(({ tool }) => tool.name)
    .filter((name) => ASKED_ON_ALLOW.has(name));
  expect([...tools.keys()].sort()).toEqual(expected.sort());
  expect(new Set(tools.values())).toEqual(new Set(["ask"]));
  for (const level of ["off", "read", "ask"] as const) {
    const { tools } = await permissionsOf(agentsBefore.get(level) ?? "");
    expect(tools.size).toBe(0);
  }
});

test("the owner's Claude asks for the home and the cameras as before, and for music no more", async () => {
  const permissions = await permissionsOf(claude);
  const of = (service: Service) =>
    everyTool
      .filter(({ connector }) => connector.service === service)
      .map(({ part, tool }) => ({
        setting: now(permissions, part.id, tool),
        isCustom: permissions.tools.has(tool.name),
      }));
  for (const service of ["sonos", "spotify"] as const) {
    for (const tool of of(service)) {
      expect(tool).toEqual({ setting: "allow", isCustom: false });
    }
  }
  const asks = (service: Service) =>
    of(service).filter(({ setting }) => setting !== "allow");
  const custom = { setting: "ask", isCustom: true };
  expect(asks("assistant")).toEqual(Array(14).fill(custom));
  expect(asks("protect")).toEqual(Array(11).fill(custom));
  expect(permissions.tools.size).toBe(14 + 11);
  for (const { connector, part } of parts) {
    const writes = ON_ALLOW.includes(connector.service) ? "allow" : "off";
    expect(permissions.columns.get(part.id)).toEqual({
      reads: "allow",
      writes,
    });
  }
});

test("a preset that the owner never changed becomes the new one", async () => {
  const presets = await app.listPresets(KEPT);
  expect(
    presets.map(({ name, about, permissions }) => ({
      name,
      about,
      permissions,
    })),
  ).toEqual(
    app.firstPresets().map((preset) => ({
      ...preset,
      // Saved Builder presets predate Clerk, even when left untouched.
      permissions: app.fillIn(
        change(
          preset.permissions,
          { part: "clerk", column: "reads", setting: "off" },
          { part: "clerk", column: "writes", setting: "off" },
        ),
      ),
    })),
  );
  for (const { newer } of presets) expect(newer).toEqual(NEWER_PARTS);
  // A rollback brings back the one from before, and no more than this one gives.
  for (const [index, { permissions }] of presets.entries()) {
    const { levels = {} } = GIVEN[index] ?? {};
    for (const { part, tool } of everyTool) {
      const had = lastRule(levels[part.id], tool);
      expect([tool.name, isMore(had, now(permissions, part.id, tool))]).toEqual(
        [tool.name, false],
      );
    }
  }
  const { rows } = await database.query(
    "select levels from presets where user_id = $1 order by created_at",
    [KEPT],
  );
  expect(rows.map(({ levels }) => levels)).toMatchObject(
    GIVEN.map(({ levels }) => levels),
  );
});

test("a preset that the owner changed keeps what it had", async () => {
  const presets = await app.listPresets(CHANGED_THEM);
  expect(presets.map(({ name, about }) => ({ name, about }))).toEqual(
    CHANGED.map(({ name, about }) => ({ name, about })),
  );
  for (const [index, { permissions }] of presets.entries()) {
    const { levels = {} } = CHANGED[index] ?? {};
    for (const { connector, part, tool } of everyTool) {
      const before = NEVER_ASK.includes(connector.service)
        ? firstRule(levels[part.id], tool)
        : lastRule(levels[part.id], tool);
      const setting = now(permissions, part.id, tool);
      expect([tool.name, setting]).toEqual([tool.name, before]);
    }
  }
});

test("what an older version had lowered stays low, and an agent without anything gets nothing", async () => {
  expectSame(await permissionsOf(lowered), "read");
  expectSame(await permissionsOf(empty), "off");
});

/** All that older versions would read about an agent. */
async function savedLevels(agentId: string) {
  const last = await database.query(
    "select part, level, service_level from agent_part_levels where agent_id = $1",
    [agentId],
  );
  const first = await database.query(
    "select service, level from agent_levels where agent_id = $1",
    [agentId],
  );
  return {
    last: new Map<PartId, Level>(
      last.rows.map(({ part, level }) => [part, level]),
    ),
    seen: new Map<PartId, Level>(
      last.rows.map(({ part, service_level }) => [part, service_level]),
    ),
    first: new Map<Service, Level>(
      first.rows.map(({ service, level }) => [service, level]),
    ),
  };
}

test("after a rollback, whoever was there before has what they had", async () => {
  for (const [level, id] of agentsBefore) {
    const { last } = await savedLevels(id);
    expect(new Set(last.values())).toEqual(new Set([level]));
    // Also once this version saved it again.
    await app.changePermissions(OWNER, id);
    const again = await savedLevels(id);
    for (const { part, tool } of everyTool) {
      const had = lastRule(level, tool);
      const has = lastRule(again.last.get(part.id), tool);
      expect([tool.name, has]).toEqual([tool.name, had]);
    }
    // The version before takes the lower of the two, if they differ.
    for (const { connector, part } of parts) {
      const first = again.first.get(connector.service);
      expect(again.seen.get(part.id)).toBe(first ?? "off");
    }
  }
});

const higher = (level: Level) => LEVELS[LEVELS.indexOf(level) + 1];

/** Reads and Writes of a connector in every way, and with each of its tools set by itself in every way. */
const ways = (id: PartId, tools: readonly Tool[]): Permissions[] =>
  SETTINGS.flatMap((reads) =>
    SETTINGS.flatMap((writes) => {
      const columns = change(
        NOTHING,
        { part: id, column: "reads", setting: reads },
        { part: id, column: "writes", setting: writes },
      );
      const alone = tools.flatMap(({ name }) =>
        SETTINGS.map((setting) => change(columns, { tool: name, setting })),
      );
      return [columns, ...alone];
    }),
  );

test("after a rollback, no tool can do more than here, whatever is set", () => {
  for (const { connector, part } of parts) {
    for (const permissions of ways(part.id, part.tools)) {
      const last = levelOfPart(part, permissions);
      const first = levelWithoutParts(connector, permissions);
      const more = part.tools.filter((tool) => {
        const setting = now(permissions, part.id, tool);
        return (
          isMore(lastRule(last, tool), setting) ||
          isMore(firstRule(first, tool), setting)
        );
      });
      expect(more.map(({ name }) => name)).toEqual([]);
      // And no less than has to be.
      const next = higher(last);
      if (!next) continue;
      const isSame = part.tools.every(
        (tool) => lastRule(next, tool) === lastRule(last, tool),
      );
      const wouldBeMore = part.tools.some((tool) =>
        isMore(lastRule(next, tool), now(permissions, part.id, tool)),
      );
      expect(isSame || wouldBeMore).toBe(true);
    }
  }
});

test("for the first versions, Google has the lowest of its three", () => {
  const google = connectors.find(({ service }) => service === "google");
  if (!google) throw new Error("No Google.");
  const [gmail, calendar, drive] = partsOf(google);
  if (!gmail || !calendar || !drive) throw new Error("Not three.");
  const on = (setting: Setting, ...ids: PartId[]) =>
    change(
      NOTHING,
      ...ids.flatMap((part) => [
        { part, column: "reads", setting } as const,
        { part, column: "writes", setting } as const,
      ]),
    );
  const two = on("allow", gmail.id, calendar.id);
  expect(levelWithoutParts(google, two)).toBe("off");
  const all = on("allow", gmail.id, calendar.id, drive.id);
  expect(levelWithoutParts(google, all)).toBe("allow");
});

let agentId: string;

beforeEach(async () => {
  agentId = await addAgent();
  await app.resetPermissions(OWNER, agentId, NOTHING);
});

const set = (part: PartId, reads: Setting, writes: Setting) =>
  [
    { part, column: "reads", setting: reads },
    { part, column: "writes", setting: writes },
  ] as const;

test("a level that an older version saves later can only take away", async () => {
  await app.changePermissions(
    OWNER,
    agentId,
    ...set("linear", "allow", "allow"),
    ...set("github", "allow", "ask"),
    ...set("google/gmail", "allow", "ask"),
    ...set("google/calendar", "allow", "allow"),
    { tool: "linear_delete_issue", setting: "ask" },
    { tool: "github_merge_pr", setting: "allow" },
  );
  const settings = async () => {
    const { columns, tools } = await permissionsOf(agentId);
    return Object.fromEntries([...columns, ...tools]);
  };
  await saveLastLevel(agentId, "linear", "ask", "allow");
  // One that this version doesn't know.
  await saveLastLevel(agentId, "github", "more" as Level, "ask");
  // The first versions had one for all of Google.
  await saveFirstLevel(agentId, "google", "read");
  const taken = {
    linear: { reads: "allow", writes: "ask" },
    linear_delete_issue: "ask",
    github: { reads: "off", writes: "off" },
    github_merge_pr: "off",
    "google/gmail": { reads: "allow", writes: "off" },
    "google/calendar": { reads: "allow", writes: "off" },
    "google/drive": { reads: "off", writes: "off" },
  };
  expect(await settings()).toMatchObject(taken);
  // Here, the owner can give it again.
  await app.changePermissions(OWNER, agentId, {
    part: "google/calendar",
    column: "writes",
    setting: "allow",
  });
  expect(await settings()).toMatchObject({
    ...taken,
    "google/calendar": { reads: "allow", writes: "allow" },
  });
});

test("an agent that an older version lets in may do nothing here", async () => {
  const id = await addAgent();
  for (const { connector, part } of parts) {
    await saveFirstLevel(id, connector.service, "allow");
    await saveLastLevel(id, part.id, "allow", "allow");
  }
  expectSame(await permissionsOf(id), "off");
});

test("a preset that an older version changes can only lose something, and one it adds is empty", async () => {
  const about = { name: "Mine", about: "" };
  const permissions = change(
    NOTHING,
    ...set("linear", "allow", "allow"),
    ...set("github", "allow", "allow"),
    { tool: "github_delete_branch", setting: "off" },
  );
  expect(await app.addPreset(OWNER, { ...about, permissions })).toBe("saved");
  const mine = async () =>
    (await app.listPresets(OWNER)).find(({ name }) => name === "Mine");
  const { rows } = await database.query(
    "select levels from presets where name = 'Mine'",
  );
  // It can't have one tool off, so it has to look only.
  expect(rows[0].levels).toMatchObject({ linear: "allow", github: "read" });
  const levels = { ...rows[0].levels, linear: "read", vercel: "allow" };
  await database.query("update presets set levels = $1 where name = 'Mine'", [
    levels,
  ]);
  const changed = (await mine())?.permissions;
  expect(changed?.columns.get("linear")).toEqual({
    reads: "allow",
    writes: "off",
  });
  expect(changed?.columns.get("github")).toEqual({
    reads: "allow",
    writes: "allow",
  });
  expect(changed?.columns.get("vercel")).toEqual({
    reads: "off",
    writes: "off",
  });
  await database.query(
    "insert into presets (user_id, name, about, levels) values ($1, 'Added', '', $2)",
    [OWNER, { linear: "allow" }],
  );
  const added = (await app.listPresets(OWNER)).find(
    ({ name }) => name === "Added",
  );
  expect([...(added?.permissions.tools ?? [])]).toEqual([]);
  expect(
    [...(added?.permissions.columns.values() ?? [])].filter(
      ({ reads, writes }) => reads !== "off" || writes !== "off",
    ),
  ).toEqual([]);
});
