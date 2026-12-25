import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { partsOf } from "@agent-tools/internal";
import type { Pool } from "pg";
import { change, NOTHING } from "../apps/mcp/access/permissions";
import { ownToolboxes, toolboxes } from "../apps/mcp/toolboxes";
import { startInProcess } from "./app-in-process";
import { columnsOf, inShort } from "./columns-of";
import { FAKE_KEY } from "./fake-linear";
import { callAs } from "./mcp-caller";

// Presets, and how an agent gets a copy of one. On a real Postgres.

const OFF = { reads: "off", writes: "off" } as const;
const EVERY = toolboxes.flatMap(partsOf).map(({ id }) => id);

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
  return { ...agents, ...presets, listRequests, changeFields };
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

const permissionsOf = async (agentId: string) =>
  (await callerFor(agentId)).permissions;

/** What the spec sets to Ask by itself, where the column is on Allow. */
const HOME = {
  assistant_control_lock: "ask",
  assistant_control_cover: "ask",
  assistant_call_service: "ask",
  assistant_run_script: "ask",
  assistant_trigger_automation: "ask",
};
const LINEAR = {
  linear_delete_issue: "ask",
  linear_create_project_update: "ask",
  linear_delete_document: "ask",
};
const GITHUB = {
  github_write_file_to_default_branch: "ask",
  github_create_release: "ask",
  github_delete_branch: "ask",
  github_start_workflow: "ask",
  github_cancel_workflow: "ask",
};

test("an owner starts with the four, and each gives what the spec says", async () => {
  const presets = await app.listPresets(owner);
  expect(
    presets.map(({ name, permissions }) => [name, inShort(permissions)]),
  ).toEqual([
    [
      "Standard",
      {
        ...{ beszel: "allow/ask", cloudflare: "allow/ask" },
        ...{ discord: "allow/ask", github: "allow/ask" },
        ...{ "google/calendar": "allow/ask", unifi: "allow/ask" },
        ...{ "uptime-kuma": "allow/ask", vercel: "allow/ask" },
        ...{ assistant: "allow/allow", linear: "allow/allow" },
        ...{ sonos: "allow/allow", spotify: "allow/allow" },
        ...HOME,
        ...LINEAR,
      },
    ],
    [
      "Look only",
      {
        cloudflare: "allow/off",
        github: "allow/off",
        linear: "allow/off",
        vercel: "allow/off",
      },
    ],
    [
      "Assistant",
      {
        ...{ "google/calendar": "allow/ask", "google/drive": "allow/ask" },
        ...{ "google/gmail": "allow/ask", assistant: "allow/allow" },
        ...{ sonos: "allow/allow", spotify: "allow/allow" },
        ...HOME,
      },
    ],
    [
      "Builder",
      {
        ...{ github: "allow/allow", linear: "allow/allow" },
        ...{ cloudflare: "allow/ask", vercel: "allow/ask" },
        ...GITHUB,
        ...LINEAR,
      },
    ],
  ]);
  for (const { permissions, newer } of presets) {
    expect([...permissions.columns.keys()]).toEqual(EVERY);
    for (const { service } of ownToolboxes) {
      expect(permissions.columns.get(service)).toEqual(OFF);
    }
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

  const mine = { name: "builder", about: "Mine", permissions: NOTHING };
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
  const mine = { name: "Mine", about: "", permissions: NOTHING };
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
  await app.allowAgent(owner, agentId, builder.permissions);
  expect(await permissionsOf(agentId)).toEqual(builder.permissions);

  const permissions = change(
    NOTHING,
    ...columnsOf("github", "allow", "allow"),
    ...columnsOf("unifi", "allow", "off"),
    { tool: "github_merge_pr", setting: "off" },
  );
  const saved = { name: "Maker", about: "More", permissions };
  expect(await app.changePreset(owner, builder.id, saved)).toBe("saved");
  expect(await permissionsOf(agentId)).toEqual(builder.permissions);
  await app.changePermissions(
    owner,
    agentId,
    ...columnsOf("github", "allow", "off"),
    { tool: "linear_delete_issue", setting: undefined },
  );
  const maker = await presetNamed("Maker");
  expect(maker).toMatchObject({ id: builder.id, about: "More" });
  expect(inShort(maker.permissions)).toEqual({
    github: "allow/allow",
    unifi: "allow/off",
    github_merge_pr: "off",
  });

  await app.deletePreset(owner, builder.id);
  const { linear_delete_issue: _, ...left } = LINEAR;
  expect(inShort(await permissionsOf(agentId))).toEqual({
    ...{ github: "allow/off", linear: "allow/allow" },
    ...{ cloudflare: "allow/ask", vercel: "allow/ask" },
    ...GITHUB,
    ...left,
  });
});

test("what an agent may do becomes a preset", async () => {
  const agentId = await signIn();
  const { permissions: before } = await presetNamed("Assistant");
  await app.allowAgent(owner, agentId, before);
  await app.changePermissions(
    owner,
    agentId,
    ...columnsOf("vercel", "ask", "off"),
    { tool: "spotify_play", setting: "ask" },
  );
  const permissions = await permissionsOf(agentId);
  await app.addPreset(owner, { name: "Muse", about: "", permissions });
  expect((await presetNamed("Muse")).permissions).toEqual(permissions);
});

test("two presets can't have the same name, whatever its capital letters", async () => {
  const { id, about, permissions } = await presetNamed("Builder");
  const taken = { name: "STANDARD", about, permissions };
  expect(await app.addPreset(owner, taken)).toBe("name taken");
  expect(await app.changePreset(owner, id, taken)).toBe("name taken");
  const same = { name: "BUILDER", about, permissions };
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
  // Saved before there was Sonos, and by a version with a connector and a tool that this one lacks.
  await database.query(
    `update presets set permissions = jsonb_set(
      permissions::jsonb #- '{columns,sonos}' #- '{levels,sonos}'
        || '{"tools": {"acme_send": "allow", "linear_delete_issue": "off"}}',
      '{columns,acme}', '{"reads": "allow", "writes": "allow"}'
    )::json where id = $1`,
    [id],
  );
  const { permissions, newer } = await presetNamed("Standard");
  expect(newer).toEqual(["sonos"]);
  expect([...permissions.columns.keys()]).toEqual(EVERY);
  const settings = inShort(permissions);
  expect(settings).toMatchObject({
    assistant: "allow/allow",
    linear_delete_issue: "off",
  });
  expect(settings).not.toHaveProperty("sonos");

  const agentId = await signIn();
  await app.allowAgent(owner, agentId, permissions);
  expect(inShort(await permissionsOf(agentId))).toEqual(settings);
  await app.changePreset(owner, id, { name, about, permissions });
  expect((await presetNamed("Standard")).newer).toEqual([]);
});

test("starting over replaces everything, and ends what the preset refuses", async () => {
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
    change(
      NOTHING,
      ...columnsOf("protect", "allow", "ask"),
      ...columnsOf("linear", "allow", "ask"),
      ...columnsOf("beszel", "allow", "allow"),
      { tool: "beszel_delete_system", setting: "ask" },
    ),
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
  const { permissions } = await presetNamed("Builder");
  await app.resetPermissions(owner, agentId, permissions);
  expect(await permissionsOf(agentId)).toEqual(permissions);
  expect(await waiting()).toEqual(["linear_comment_on_issue"]);
});

test("an agent that comes back has only what it's let in with", async () => {
  const agentId = await signIn();
  const { permissions: before } = await presetNamed("Standard");
  await app.allowAgent(owner, agentId, before);
  await app.disconnectAgent(owner, agentId);
  const { permissions } = await presetNamed("Look only");
  await app.resetPermissions(owner, agentId, permissions);
  expect(await app.findAgent(owner, agentId)).toBeUndefined();
  await app.allowAgent(owner, agentId, permissions);
  expect(await permissionsOf(agentId)).toEqual(permissions);
  // A second press doesn't take back what the owner changed since.
  await app.changePermissions(owner, agentId, {
    ...{ part: "github", column: "writes", setting: "ask" },
  });
  await app.allowAgent(owner, agentId, permissions);
  expect(inShort(await permissionsOf(agentId)).github).toBe("allow/ask");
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
