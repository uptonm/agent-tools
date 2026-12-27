import {
  afterAll,
  beforeAll,
  beforeEach,
  expect,
  mock,
  spyOn,
  test,
} from "bun:test";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { PartId } from "@agent-tools/internal";
import type { Pool } from "pg";
import { change, NOTHING } from "../apps/mcp/access/permissions";
import { apiPresetOf } from "../apps/mcp/app/(modules)/agents/api-preset";
import { startInProcess } from "./app-in-process";
import { columnsOf, inShort } from "./columns-of";
import { EVERY_PART } from "./every-part";
import { FAKE_KEY } from "./fake-linear";
import { FAKE_SPOTIFY_APP } from "./fake-spotify";
import { FakeHome } from "./fake-text-home";
import { callAs } from "./mcp-caller";

// What the buttons on the Agents page do, whoever sends their forms. On a real Postgres.

const HOSTED_APP = join(import.meta.dir, "../apps/mcp");
const PARTS = EVERY_PART;
/** This server has no app for these, so no page shows them. */
const NOT_OFFERED: PartId[] = ["github", "google/gmail", "spotify"];

let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;
/** Who is signed in. Without one, whoever sends the form isn't the owner. */
let owner: string | undefined;

/** After the settings are in place. */
async function loadApp() {
  const clerk = await import("../apps/mcp/auth/clerk");
  await mock.module("../apps/mcp/auth/clerk", () => ({
    ...clerk,
    requireOwner: async () => {
      if (!owner) throw new Error("Not the owner.");
      return owner;
    },
  }));
  await mock.module(Bun.resolveSync("next/cache", HOSTED_APP), () => ({
    revalidatePath: () => {},
  }));
  const actions = await import("../apps/mcp/app/(modules)/agents/actions");
  const presetActions = await import(
    "../apps/mcp/app/(modules)/agents/presets/actions"
  );
  const agents = await import("../apps/mcp/db/agents");
  const presets = await import("../apps/mcp/db/presets");
  const { readPause } = await import("../apps/mcp/db/pause");
  const { listRequests } = await import("../apps/mcp/db/approvals");
  const { changeFields } = await import("../apps/mcp/db/key-store");
  const { offeredConnectors } = await import("../apps/mcp/calls/offered");
  const { suggestionsFor } = await import(
    "../apps/mcp/suggestions/suggestions"
  );
  return {
    suggestionsFor,
    ...agents,
    ...presets,
    readPause,
    listRequests,
    changeFields,
    offeredConnectors,
    actions,
    presetActions,
  };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
}, 60_000);

afterAll(() => stop());

beforeEach(() => {
  owner = `user_${randomUUID()}`;
});

const me = () => owner ?? "";

function formOf(fields: Record<string, string>): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return form;
}

/** An agent that the owner approved at Clerk, and nowhere else. */
async function signIn(): Promise<string> {
  const clientId = randomUUID();
  const returnsTo = "https://agent.example";
  await app.addAgent(me(), { clientId, name: "Muse", returnsTo });
  const { rows } = await database.query(
    "select id from agents where client_id = $1",
    [clientId],
  );
  return rows[0].id;
}

async function callerFor(id: string) {
  const caller = await app.findAgent(me(), id);
  if (!caller) throw new Error("No such agent.");
  return caller;
}

const settingsOf = async (id: string) =>
  inShort((await callerFor(id)).permissions);

async function presetNamed(name: string) {
  const presets = await app.listPresets(me());
  const preset = presets.find((each) => each.name === name);
  if (!preset) throw new Error(`No preset ${name}.`);
  return preset;
}

const names = async () => (await app.listPresets(me())).map(({ name }) => name);

/** Next's way to go to another page is an error. */
const goesBack = (action: Promise<unknown>) =>
  expect(action).rejects.toMatchObject({
    digest: expect.stringContaining(";/agents/connect;"),
  });

test("no button does anything for somebody who isn't the owner", async () => {
  const id = await signIn();
  await app.allowAgent(
    me(),
    id,
    change(NOTHING, ...columnsOf("linear", "allow", "ask")),
  );
  const preset = await presetNamed("Builder");
  const before = [await callerFor(id), await names()];
  const user = me();
  owner = undefined;
  const form = formOf({
    id,
    presetId: preset.id,
    name: "Theirs",
    about: "",
    toolList: "all",
    ...Object.fromEntries(
      PARTS.flatMap((part) => [
        [`reads:${part}`, "allow"],
        [`writes:${part}`, "allow"],
      ]),
    ),
    "tool:linear_delete_issue": "allow",
  });
  const { savePreset, ...others } = app.presetActions;
  const actions = [
    ...Object.values(app.actions),
    ...Object.values(others),
    (sent: FormData) => savePreset(undefined, sent),
  ];
  expect(actions.length).toBeGreaterThan(8);
  for (const action of actions) {
    await expect(action(form)).rejects.toThrow("Not the owner.");
    form.set("id", form.get("id") === id ? preset.id : id);
  }
  owner = user;
  expect([await callerFor(id), await names()]).toEqual(before);
  expect(await app.readPause(me())).toBeUndefined();
});

test("Allow gives exactly what the page shows, and the rest is off", async () => {
  const id = await signIn();
  await app.actions.allow(
    formOf({
      id,
      "reads:linear": "allow",
      "writes:linear": "ask",
      "writes:sonos": "allow",
      "tool:linear_delete_issue": "off",
      "tool:sonos_get_volume": "ask",
      // The preset has it on Ask, and the owner put it back.
      "tool:linear_delete_document": "",
    }),
  );
  expect(await settingsOf(id)).toEqual({
    linear: "allow/ask",
    sonos: "off/allow",
    linear_delete_issue: "off",
    sonos_get_volume: "ask",
  });
  const { columns } = (await callerFor(id)).permissions;
  expect(columns.size).toBe(PARTS.length);
});

test("a press on the page changes one thing, and a tool can go back to its column", async () => {
  const id = await signIn();
  const both = { "reads:linear": "allow", "writes:linear": "ask" };
  await app.actions.allow(formOf({ id, ...both }));
  const press = (fields: Record<string, string>) =>
    app.actions.choose(formOf({ id, ...fields }));
  await press({ "tool:linear_create_issue": "allow" });
  await press({ "tool:linear_delete_issue": "off" });
  await press({ "writes:linear": "off" });
  expect(await settingsOf(id)).toEqual({
    linear: "allow/off",
    linear_create_issue: "allow",
    linear_delete_issue: "off",
  });
  await press({ "tool:linear_create_issue": "" });
  expect(await settingsOf(id)).toEqual({
    linear: "allow/off",
    linear_delete_issue: "off",
  });
  await press({ "tool:linear_delete_issue": "", "reads:linear": "ask" });
  expect(await settingsOf(id)).toEqual({ linear: "ask/off" });
});

test("a second press on Allow does nothing", async () => {
  const id = await signIn();
  const form = formOf({
    id,
    "reads:linear": "allow",
    "writes:linear": "allow",
  });
  await app.actions.allow(form);
  await app.actions.choose(formOf({ id, "writes:linear": "off" }));
  await app.actions.allow(form);
  expect(await settingsOf(id)).toEqual({ linear: "allow/off" });
});

test("a form with a setting that there isn't, or with none, lets nobody in", async () => {
  const id = await signIn();
  const forms: Record<string, string>[] = [
    { "reads:linear": "ask", "writes:sonos": "everything" },
    // What the versions before called it.
    { "reads:linear": "read" },
    { linear: "allow" },
    { "reads:linear": "" },
    { "tool:linear_delete_issue": "always" },
    { "reads:nothing": "allow", "tool:nothing": "allow" },
    {},
  ];
  for (const settings of forms) {
    await expect(
      app.actions.allow(formOf({ id, ...settings })),
    ).rejects.toThrow();
  }
  expect((await callerFor(id)).isWaiting).toBe(true);
});

test("starting over replaces everything with the preset's, and ends what no longer fits", async () => {
  await app.changeFields(me(), "linear", () => ({ apiKey: FAKE_KEY }));
  const id = await signIn();
  await app.actions.allow(
    formOf({
      id,
      "reads:linear": "allow",
      "writes:linear": "ask",
      "writes:protect": "allow",
      "tool:sonos_set_volume": "off",
    }),
  );
  const comment = { issue: "ENG-18", body: "Hello", confirm: true };
  const asked = await callAs(
    await callerFor(id),
    "linear_comment_on_issue",
    comment,
  );
  expect(asked.text).toStartWith("approval_required:");

  const { id: presetId } = await presetNamed("Assistant");
  // The form can't say what the preset gives.
  const form = formOf({
    id,
    presetId,
    presetApi: (await apiPresetOf([], NOTHING)).snapshot,
    "writes:linear": "allow",
  });
  expect(await app.actions.startOver(form)).toBe(true);
  // Google and Spotify aren't offered here, so the page didn't show them.
  expect(await settingsOf(id)).toEqual({
    assistant: "allow/allow",
    sonos: "allow/allow",
    assistant_control_lock: "ask",
    assistant_control_cover: "ask",
    assistant_call_service: "ask",
    assistant_run_script: "ask",
    assistant_trigger_automation: "ask",
  });
  expect(await app.listRequests(me(), ["waiting"])).toEqual([]);
});

test("starting over from a preset that's gone, or for an agent that waits, changes nothing", async () => {
  const id = await signIn();
  const { id: presetId } = await presetNamed("Builder");
  await app.actions.startOver(
    formOf({
      id,
      presetId,
      presetApi: (await apiPresetOf([], NOTHING)).snapshot,
    }),
  );
  expect((await callerFor(id)).isWaiting).toBe(true);

  await app.actions.allow(formOf({ id, "reads:linear": "allow" }));
  await app.deletePreset(me(), presetId);
  expect(await app.actions.startOver(formOf({ id, presetId }))).toBe(false);
  expect(await settingsOf(id)).toEqual({ linear: "allow/off" });
});

test("Allow and Start over copy just the API settings that were shown", async () => {
  const group = "spotify/player";
  const setting = { reads: "off", writes: "allow", upTo: 1 } as const;
  const off = "spotify_api_seek_to_position_in_currently_playing_track";
  const stale = "spotify_api_set_repeat_mode_on_users_playback";
  await app.addPreset(me(), {
    name: "Player",
    about: "",
    permissions: change(
      NOTHING,
      { group, setting },
      { tool: off, setting: "off", since: 1 },
      { tool: stale, setting: "ask", since: 2 },
    ),
  });
  const preset = await presetNamed("Player");
  const shown = async () =>
    apiPresetOf(await app.offeredConnectors(me()), preset.permissions);
  const hidden = await shown();
  expect(hidden.lines).toEqual([]);
  const id = await signIn();
  const form = formOf({
    id,
    presetId: preset.id,
    presetApi: hidden.snapshot,
    "reads:linear": "allow",
  });

  process.env.SPOTIFY_CLIENT_ID = FAKE_SPOTIFY_APP.clientId;
  process.env.SPOTIFY_CLIENT_SECRET = FAKE_SPOTIFY_APP.clientSecret;
  try {
    await expect(app.actions.allow(form)).rejects.toMatchObject({
      digest: expect.stringContaining(`;/agents/${id}?problem=preset;`),
    });
    expect((await callerFor(id)).isWaiting).toBe(true);

    await app.actions.allow(formOf({ id, "reads:linear": "allow" }));
    expect(await app.actions.startOver(form)).toBe(
      "The preset changed. Open the page again.",
    );
    expect(await settingsOf(id)).toEqual({ linear: "allow/off" });

    const visible = await shown();
    expect(visible.lines.map(({ title }) => title)).toEqual([
      "Spotify · Playback and devices",
      "Spotify · Seek To Position",
    ]);
    form.set("presetApi", visible.snapshot);
    expect(await app.actions.startOver(form)).toBe(true);
    const { groups, tools } = (await callerFor(id)).permissions;
    expect(groups?.get(group)).toEqual(setting);
    expect(tools.get(off)).toBe("off");
    expect(tools.has(stale)).toBe(false);

    await goesBack(
      app.presetActions.savePreset(
        undefined,
        formOf({
          id: preset.id,
          name: "Player renamed",
          about: "",
        }),
      ),
    );
    const edited = await presetNamed("Player renamed");
    expect(edited.permissions.groups).toEqual(preset.permissions.groups);
    expect(edited.permissions.tools).toEqual(preset.permissions.tools);
    expect(edited.permissions.toolVersions).toEqual(
      preset.permissions.toolVersions,
    );
    await goesBack(
      app.presetActions.savePreset(
        undefined,
        formOf({
          presetId: preset.id,
          presetApi: visible.snapshot,
          name: "Copy of Player",
          about: "",
        }),
      ),
    );
    const copy = await presetNamed("Copy of Player");
    expect(copy.permissions.groups).toEqual(groups);
    expect(copy.permissions.tools).toEqual(tools);
  } finally {
    delete process.env.SPOTIFY_CLIENT_ID;
    delete process.env.SPOTIFY_CLIENT_SECRET;
  }
});

test("what an agent may do becomes a preset, by a name that's free", async () => {
  const id = await signIn();
  const named = (name: string) => formOf({ id, name, about: " For  papers " });
  await expect(app.actions.saveAsPreset(named("Mine"))).rejects.toThrow();

  await app.actions.allow(
    formOf({
      id,
      "reads:linear": "allow",
      "writes:sonos": "ask",
      "tool:linear_create_issue": "ask",
    }),
  );
  expect(await app.actions.saveAsPreset(named(" builder "))).toBe(
    "There's already a preset with this name.",
  );
  expect(await app.actions.saveAsPreset(named(" "))).toBe("Give it a name.");
  expect(await app.actions.saveAsPreset(named("x".repeat(41)))).toStartWith(
    "Keep the name under 40",
  );
  expect(await names()).toHaveLength(4);

  expect(await app.actions.saveAsPreset(named("Mine"))).toBeUndefined();
  const { about, permissions, newer } = await presetNamed("Mine");
  expect(about).toBe("For papers");
  expect(inShort(permissions)).toEqual({
    linear: "allow/off",
    sonos: "off/ask",
    linear_create_issue: "ask",
  });
  expect(newer).toEqual([]);

  const other = owner;
  owner = `user_${randomUUID()}`;
  await expect(app.actions.saveAsPreset(named("Theirs"))).rejects.toThrow();
  owner = other;
});

test("a preset is made and changed on its page, and keeps what the page doesn't show", async () => {
  const { savePreset, removePreset } = app.presetActions;
  const save = (fields: Record<string, string>) =>
    savePreset(undefined, formOf(fields));
  const mine = { name: "Mine", about: "" };
  await goesBack(
    save({ ...mine, "writes:linear": "allow", "tool:linear_get_issue": "ask" }),
  );
  expect(inShort((await presetNamed("Mine")).permissions)).toEqual({
    linear: "off/allow",
    linear_get_issue: "ask",
  });
  expect(await save({ ...mine, name: "mine" })).toBe(
    "There's already a preset with this name.",
  );

  const { id, permissions } = await presetNamed("Standard");
  expect(permissions.tools.get("linear_delete_issue")).toBe("ask");
  await goesBack(
    save({
      ...{ id, name: "Usual", about: "" },
      "writes:linear": "off",
      "tool:linear_delete_issue": "",
    }),
  );
  const changed = await presetNamed("Usual");
  expect(changed.id).toBe(id);
  expect(changed.permissions.columns.get("linear")).toEqual({
    reads: "allow",
    writes: "off",
  });
  const { tools } = changed.permissions;
  expect(tools.has("linear_delete_issue")).toBe(false);
  expect(tools.get("linear_delete_document")).toBe("ask");
  for (const part of NOT_OFFERED) {
    expect(changed.permissions.columns.get(part)).toEqual(
      permissions.columns.get(part),
    );
  }

  await goesBack(removePreset(formOf({ id })));
  await goesBack(removePreset(formOf({ id })));
  expect(await names()).not.toContain("Usual");
  expect(await save({ id, name: "Usual", about: "" })).toStartWith(
    "This preset is gone.",
  );
});

test("a disconnected agent is out, also when its requests can't be taken away", async () => {
  const id = await signIn();
  const agent = { userId: me(), agentId: id };
  const { suggest, outcome } = app.suggestionsFor(new FakeHome());
  const made = await Promise.all(
    ["one", "two", "three"].map((place) =>
      suggest(agent, place, { after: "New.", why: "It's missing." }),
    ),
  );
  const statuses = async () => {
    const { rows } = await database.query(
      "select status from decisions where user_id = $1",
      [me()],
    );
    return rows.map(({ status }) => status);
  };
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  await database.query(
    "alter table decisions add constraint never_gone check (status <> 'gone') not valid",
  );
  try {
    await app.actions.disconnect(formOf({ id }));
    expect(quiet.mock.calls.flat()).toEqual(
      made.map(() =>
        expect.stringContaining("a request has nothing left in it"),
      ),
    );
  } finally {
    await database.query("alter table decisions drop constraint never_gone");
    quiet.mockRestore();
  }
  expect(await statuses()).toEqual(["waiting", "waiting", "waiting"]);
  for (const one of made) {
    expect(await outcome(id, one.id)).toMatchObject({ status: "cancelled" });
  }
  const { rows } = await database.query(
    "select disconnected_at from agents where id = $1",
    [id],
  );
  expect(rows[0].disconnected_at).toBeInstanceOf(Date);

  // Usually they go with it.
  const other = await signIn();
  await suggest({ ...agent, agentId: other }, "four", {
    ...{ after: "New.", why: "It's missing." },
  });
  await app.actions.disconnect(formOf({ id: other }));
  expect((await statuses()).toSorted()).toEqual([
    ...["gone", "waiting", "waiting", "waiting"],
  ]);
});

test("one press pauses, and one resumes", async () => {
  await app.actions.pause();
  expect(await app.readPause(me())).toBeInstanceOf(Date);
  await app.actions.resume();
  expect(await app.readPause(me())).toBeUndefined();
});
