import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { connectors } from "@agent-tools/catalog";
import { type Level, type PartId, partsOf } from "@agent-tools/internal";
import type { Pool } from "pg";
import { startInProcess } from "./app-in-process";
import { FAKE_KEY } from "./fake-linear";
import { callAs } from "./mcp-caller";

// Presets, and how an agent gets a copy of one. On a real Postgres.

const EVERY = connectors.flatMap(partsOf).map(({ id }) => id);

let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;
/** A new one for each test, who never saw a preset. */
let owner: string;

/** After the settings are in place. */
async function loadApp() {
  const agents = await import("../apps/mcp/db/agents");
  const presets = await import("../apps/mcp/db/presets");
  const { listRequests } = await import("../apps/mcp/db/approvals");
  const { changeFields } = await import("../apps/mcp/db/key-store");
  const { levelsFrom } = await import("../apps/mcp/access/levels");
  return { ...agents, ...presets, listRequests, changeFields, levelsFrom };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
}, 60_000);

afterAll(() => stop());

beforeEach(() => {
  owner = `user_${randomUUID()}`;
});

async function presetNamed(name: string) {
  const preset = (await app.listPresets(owner)).find(
    (each) => each.name === name,
  );
  if (!preset) throw new Error(`No preset ${name}.`);
  return preset;
}

const names = async () =>
  (await app.listPresets(owner)).map(({ name }) => name);

/** An agent that the owner approved at Clerk, and nowhere else. */
async function signIn(): Promise<string> {
  const clientId = randomUUID();
  const returnsTo = "https://agent.example";
  await app.addAgent(owner, { clientId, name: "Muse", returnsTo });
  const { rows } = await database.query(
    "select id from agents where client_id = $1",
    [clientId],
  );
  return rows[0].id;
}

async function callerFor(agentId: string) {
  const caller = await app.findAgent(owner, agentId);
  if (!caller) throw new Error("No such agent.");
  return caller;
}

const levelsOf = async (agentId: string) => (await callerFor(agentId)).levels;

/** What has each level, without what's off. */
function given(levels: ReadonlyMap<PartId, Level>) {
  const at = (wanted: Level) =>
    [...levels].filter(([, level]) => level === wanted).map(([id]) => id);
  return Object.fromEntries(
    (["read", "ask", "allow"] as const)
      .map((level) => [level, at(level).sort()] as const)
      .filter(([, ids]) => ids.length > 0),
  );
}

test("an owner starts with the four, and each gives what the spec says", async () => {
  const presets = await app.listPresets(owner);
  expect(presets.map(({ name, levels }) => [name, given(levels)])).toEqual([
    [
      "Standard",
      {
        ask: [
          "beszel",
          "cloudflare",
          "discord",
          "github",
          "google/calendar",
          "spotify",
          "unifi",
          "uptime-kuma",
          "vercel",
        ],
        allow: ["assistant", "linear", "sonos"],
      },
    ],
    ["Look only", { read: ["cloudflare", "github", "linear", "vercel"] }],
    [
      "Assistant",
      {
        ask: ["google/calendar", "google/drive", "google/gmail"],
        allow: ["assistant", "sonos"],
      },
    ],
    ["Builder", { ask: ["cloudflare", "github", "linear", "vercel"] }],
  ]);
  for (const { levels, newer } of presets) {
    expect([...levels.keys()]).toEqual(EVERY);
    expect(newer).toEqual([]);
  }
});

test("the four come once, also when two pages ask at the same time", async () => {
  const lists = await Promise.all([
    app.listPresets(owner),
    app.listPresets(owner),
    app.listPresets(owner),
  ]);
  for (const list of lists) expect(list).toEqual(lists[0] ?? []);
  expect(lists[0]).toHaveLength(4);
});

test("a deleted preset stays away, the last one too, until the owner brings the four back", async () => {
  const [first, ...rest] = await app.listPresets(owner);
  await app.deletePreset(owner, first?.id ?? "");
  expect(await names()).toEqual(["Look only", "Assistant", "Builder"]);
  for (const { id } of rest) await app.deletePreset(owner, id);
  expect(await names()).toEqual([]);
  expect(await names()).toEqual([]);

  const mine = { name: "builder", about: "Mine", levels: new Map() };
  expect(await app.addPreset(owner, mine)).toBe("saved");
  await Promise.all([app.addFirstPresets(owner), app.addFirstPresets(owner)]);
  expect(await names()).toEqual([
    "builder",
    "Standard",
    "Look only",
    "Assistant",
  ]);
  expect((await presetNamed("builder")).about).toBe("Mine");
});

test("saving one before the list was ever open doesn't cost the four", async () => {
  const mine = { name: "Mine", about: "", levels: new Map() };
  expect(await app.addPreset(owner, mine)).toBe("saved");
  expect(await names()).toEqual([
    "Standard",
    "Look only",
    "Assistant",
    "Builder",
    "Mine",
  ]);
});

test("an agent gets a copy: neither changes with the other", async () => {
  const agentId = await signIn();
  const builder = await presetNamed("Builder");
  await app.allowAgent(owner, agentId, builder.levels);
  expect(await levelsOf(agentId)).toEqual(builder.levels);

  const changed = app.levelsFrom({ github: "allow", unifi: "read" });
  const saved = { name: "Maker", about: "More", levels: changed };
  expect(await app.changePreset(owner, builder.id, saved)).toBe("saved");
  expect(await levelsOf(agentId)).toEqual(builder.levels);
  await app.setLevels(owner, agentId, [["github", "read"]]);
  const maker = await presetNamed("Maker");
  expect(maker).toMatchObject({ id: builder.id, about: "More" });
  expect(given(maker.levels)).toEqual({ read: ["unifi"], allow: ["github"] });

  await app.deletePreset(owner, builder.id);
  expect(given(await levelsOf(agentId))).toEqual({
    read: ["github"],
    ask: ["cloudflare", "linear", "vercel"],
  });
});

test("an agent's levels become a preset", async () => {
  const agentId = await signIn();
  await app.allowAgent(owner, agentId, (await presetNamed("Assistant")).levels);
  await app.setLevels(owner, agentId, [["spotify", "allow"]]);
  const levels = await levelsOf(agentId);
  await app.addPreset(owner, { name: "Muse", about: "", levels });
  expect((await presetNamed("Muse")).levels).toEqual(levels);
});

test("two presets can't have the same name, whatever its capital letters", async () => {
  const { id, about, levels } = await presetNamed("Builder");
  const taken = { name: "STANDARD", about, levels };
  expect(await app.addPreset(owner, taken)).toBe("name taken");
  expect(await app.changePreset(owner, id, taken)).toBe("name taken");
  const same = { name: "BUILDER", about, levels };
  expect(await app.changePreset(owner, id, same)).toBe("saved");
  expect(await names()).toEqual([
    "Standard",
    "Look only",
    "Assistant",
    "BUILDER",
  ]);
  await app.deletePreset(owner, id);
  expect(await app.changePreset(owner, id, same)).toBe("gone");
});

test("what's newer than a preset is off in it, until the owner saves it", async () => {
  const { id, name, about } = await presetNamed("Standard");
  // Saved before there was Sonos, and by a version with a level and a connector that this one lacks.
  await database.query(
    `update presets set levels = (levels::jsonb - 'sonos' || '{"linear": "all", "acme": "allow"}')::json where id = $1`,
    [id],
  );
  const { levels, newer } = await presetNamed("Standard");
  expect(newer).toEqual(["sonos"]);
  expect([...levels.keys()]).toEqual(EVERY);
  expect(given(levels).allow).toEqual(["assistant"]);

  const agentId = await signIn();
  await app.allowAgent(owner, agentId, levels);
  expect(await levelsOf(agentId)).toEqual(levels);
  await app.changePreset(owner, id, { name, about, levels });
  expect((await presetNamed("Standard")).newer).toEqual([]);
});

test("starting over replaces every level, and ends what the preset refuses", async () => {
  await app.changeFields(owner, "protect", () => ({
    address: "https://192.0.2.1",
    username: "agent",
    password: "a password",
  }));
  await app.changeFields(owner, "linear", () => ({ apiKey: FAKE_KEY }));
  const agentId = await signIn();
  await app.allowAgent(
    owner,
    agentId,
    app.levelsFrom({ protect: "ask", linear: "ask", beszel: "allow" }),
  );
  const caller = await callerFor(agentId);
  await callAs(caller, "protect_turn_on_light", { light: "x", confirm: true });
  await callAs(caller, "linear_comment_on_issue", {
    issue: "ENG-18",
    body: "Hello",
    confirm: true,
  });
  const waiting = async () =>
    (await app.listRequests(owner, ["waiting"])).map(({ tool }) => tool).sort();
  expect(await waiting()).toEqual([
    "linear_comment_on_issue",
    "protect_turn_on_light",
  ]);
  const { levels } = await presetNamed("Builder");
  await app.resetLevels(owner, agentId, levels);
  expect(await levelsOf(agentId)).toEqual(levels);
  expect(await waiting()).toEqual(["linear_comment_on_issue"]);
});

test("an agent that comes back has only what it's let in with", async () => {
  const agentId = await signIn();
  await app.allowAgent(owner, agentId, (await presetNamed("Standard")).levels);
  await app.disconnectAgent(owner, agentId);
  const { levels } = await presetNamed("Look only");
  await app.resetLevels(owner, agentId, levels);
  expect(await app.findAgent(owner, agentId)).toBeUndefined();
  await app.allowAgent(owner, agentId, levels);
  expect(await levelsOf(agentId)).toEqual(levels);
  // A second press doesn't take back what the owner changed since.
  await app.setLevels(owner, agentId, [["github", "ask"]]);
  await app.allowAgent(owner, agentId, levels);
  expect((await levelsOf(agentId)).get("github")).toBe("ask");
});

test("nobody reaches another owner's presets", async () => {
  const preset = await presetNamed("Builder");
  const other = `user_${randomUUID()}`;
  expect(await app.findPreset(other, preset.id)).toBeUndefined();
  expect(await app.changePreset(other, preset.id, preset)).toBe("gone");
  await app.deletePreset(other, preset.id);
  expect(await app.findPreset(owner, preset.id)).toEqual(preset);
  // The same name is free for them.
  expect((await app.listPresets(other)).map(({ name }) => name)).toEqual(
    await names(),
  );
});
