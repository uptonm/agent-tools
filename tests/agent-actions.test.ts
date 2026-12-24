import { afterAll, beforeAll, beforeEach, expect, mock, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { connectors } from "@agent-tools/catalog";
import { type Level, type PartId, partsOf } from "@agent-tools/internal";
import type { Pool } from "pg";
import { startInProcess } from "./app-in-process";
import { FAKE_KEY } from "./fake-linear";
import { callAs } from "./mcp-caller";

// What the buttons on the Agents page do, whoever sends their forms. On a real Postgres.

const HOSTED_APP = join(import.meta.dir, "../apps/mcp");
const PARTS = connectors.flatMap(partsOf).map(({ id }) => id);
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
  return {
    ...agents,
    ...presets,
    readPause,
    listRequests,
    changeFields,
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

/** Without what's off. */
const given = (levels: ReadonlyMap<PartId, Level>) =>
  Object.fromEntries([...levels].filter(([, level]) => level !== "off"));

const levelsOf = async (id: string) => given((await callerFor(id)).levels);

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
    digest: expect.stringContaining(";/agents;"),
  });

test("no button does anything for somebody who isn't the owner", async () => {
  const id = await signIn();
  await app.allowAgent(me(), id, new Map([["linear", "ask"]]));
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
    ...Object.fromEntries(PARTS.map((part) => [part, "allow"])),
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

test("Allow gives exactly the levels that the page shows, and the rest is off", async () => {
  const id = await signIn();
  await app.actions.allow(formOf({ id, linear: "ask", sonos: "allow" }));
  expect(await levelsOf(id)).toEqual({ linear: "ask", sonos: "allow" });
  expect((await callerFor(id)).levels.size).toBe(PARTS.length);
});

test("a second press on Allow does nothing", async () => {
  const id = await signIn();
  const form = formOf({ id, linear: "allow" });
  await app.actions.allow(form);
  await app.actions.choose(formOf({ id, linear: "read" }));
  await app.actions.allow(form);
  expect(await levelsOf(id)).toEqual({ linear: "read" });
});

test("a form with a level that there isn't, or with none, lets nobody in", async () => {
  const id = await signIn();
  const forms: Record<string, string>[] = [
    { linear: "ask", sonos: "everything" },
    { linear: "" },
    { nothing: "allow" },
    {},
  ];
  for (const levels of forms) {
    await expect(
      app.actions.allow(formOf({ id, ...levels })),
    ).rejects.toThrow();
  }
  expect((await callerFor(id)).isWaiting).toBe(true);
});

test("starting over replaces every level with the preset's, and ends what no longer fits", async () => {
  await app.changeFields(me(), "linear", () => ({ apiKey: FAKE_KEY }));
  const id = await signIn();
  await app.actions.allow(formOf({ id, linear: "ask", protect: "allow" }));
  const comment = { issue: "ENG-18", body: "Hello", confirm: true };
  const asked = await callAs(
    await callerFor(id),
    "linear_comment_on_issue",
    comment,
  );
  expect(asked.text).toStartWith("approval_required:");

  const { id: presetId } = await presetNamed("Assistant");
  // The form can't say what the preset gives.
  const form = formOf({ id, presetId, linear: "allow" });
  expect(await app.actions.startOver(form)).toBe(true);
  // Its three from Google aren't offered here, so the page didn't show them.
  expect(await levelsOf(id)).toEqual({ assistant: "allow", sonos: "allow" });
  expect(await app.listRequests(me(), ["waiting"])).toEqual([]);
});

test("starting over from a preset that's gone, or for an agent that waits, changes nothing", async () => {
  const id = await signIn();
  const { id: presetId } = await presetNamed("Builder");
  await app.actions.startOver(formOf({ id, presetId }));
  expect((await callerFor(id)).isWaiting).toBe(true);

  await app.actions.allow(formOf({ id, linear: "read" }));
  await app.deletePreset(me(), presetId);
  expect(await app.actions.startOver(formOf({ id, presetId }))).toBe(false);
  expect(await levelsOf(id)).toEqual({ linear: "read" });
});

test("an agent's levels become a preset, by a name that's free", async () => {
  const id = await signIn();
  const named = (name: string) => formOf({ id, name, about: " For  papers " });
  await expect(app.actions.saveAsPreset(named("Mine"))).rejects.toThrow();

  await app.actions.allow(formOf({ id, linear: "read", sonos: "ask" }));
  expect(await app.actions.saveAsPreset(named(" builder "))).toBe(
    "There's already a preset with this name.",
  );
  expect(await app.actions.saveAsPreset(named(" "))).toBe("Give it a name.");
  expect(await app.actions.saveAsPreset(named("x".repeat(41)))).toStartWith(
    "Keep the name under 40",
  );
  expect(await names()).toHaveLength(4);

  expect(await app.actions.saveAsPreset(named("Mine"))).toBeUndefined();
  const { about, levels, newer } = await presetNamed("Mine");
  expect(about).toBe("For papers");
  expect(given(levels)).toEqual({ linear: "read", sonos: "ask" });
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
  await goesBack(save({ name: "Mine", about: "", linear: "allow" }));
  expect(given((await presetNamed("Mine")).levels)).toEqual({
    linear: "allow",
  });
  expect(await save({ name: "mine", about: "", linear: "ask" })).toBe(
    "There's already a preset with this name.",
  );

  const { id, levels } = await presetNamed("Standard");
  await goesBack(save({ id, name: "Usual", about: "", linear: "off" }));
  const changed = await presetNamed("Usual");
  expect(changed.id).toBe(id);
  expect(changed.levels.get("linear")).toBe("off");
  for (const part of NOT_OFFERED) {
    expect(changed.levels.get(part)).toBe(levels.get(part) as Level);
  }
  expect(changed.levels.get("spotify")).toBe("ask");

  await goesBack(removePreset(formOf({ id })));
  await goesBack(removePreset(formOf({ id })));
  expect(await names()).not.toContain("Usual");
  expect(await save({ id, name: "Usual", about: "" })).toStartWith(
    "This preset is gone.",
  );
});

test("one press pauses, and one resumes", async () => {
  await app.actions.pause();
  expect(await app.readPause(me())).toBeInstanceOf(Date);
  await app.actions.resume();
  expect(await app.readPause(me())).toBeUndefined();
});
