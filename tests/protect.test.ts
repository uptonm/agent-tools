import { afterAll, beforeEach, expect, test } from "bun:test";
import type { ToolContext } from "@agent-tools/internal";
import { protect } from "@agent-tools/protect";
import {
  PICTURE,
  PROTECT_KEY,
  PROTECT_LOGIN,
  startFakeProtect,
} from "./fake-protect";
import { HIDE_ME } from "./hide-me";
import { protectCases, protectKeyCases } from "./protect-cases";

const fake = startFakeProtect();
beforeEach(() => fake.reset());
afterAll(() => fake.stop());

const saved = (fields: Record<string, string>): ToolContext => ({
  userId: "user_owner",
  keys: { read: async () => ({ address: fake.address, ...fields }) },
});

/** A connection from before there was an API key. */
const context = (fields: Record<string, string> = {}) =>
  saved({ ...PROTECT_LOGIN, ...fields });

const toolNamed = (name: string) => {
  const tool = protect.tools.find((each) => each.name === `protect_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  return tool;
};

const call = (name: string, input: object = {}, fields = {}) =>
  toolNamed(name).run(input, context(fields));

const ONLY_KEY = saved({ apiKey: PROTECT_KEY });
const callWithKey = (name: string, input: object = {}) =>
  toolNamed(name).run(input, ONLY_KEY);
const previewOf = async (name: string, input: object) =>
  (await toolNamed(name).describe?.(input, ONLY_KEY))?.preview;

const refusalOf = (running: Promise<unknown>) =>
  running.then(
    () => "nothing",
    ({ code, message }) => `${code}: ${message}`,
  );

test("the cases cover every tool, and what changes something is destructive", () => {
  const cases = [...protectCases, ...protectKeyCases];
  const tested = cases.map(({ tool }) => tool);
  expect(
    [...tested, "protect_take_snapshot", "protect_open_talkback"].sort(),
  ).toEqual(protect.tools.map(({ name }) => name).sort());

  const destructive = cases
    .filter(({ change }) => change)
    .map(({ tool }) => tool);
  expect(
    protect.tools
      .filter(({ effect }) => effect !== "read")
      .map(({ name, effect }) => `${name} ${effect}`)
      .sort(),
  ).toEqual(
    [...destructive, "protect_open_talkback"]
      .map((name) => `${name} destructive`)
      .sort(),
  );
});

test.each(protectCases)("$tool", async ({ tool, input, output, change }) => {
  const name = tool.replace("protect_", "");
  if (change) {
    expect(await refusalOf(call(name, input))).toStartWith(
      "confirmation_required",
    );
    expect(fake.changes).toEqual([]);
  }
  const result = await call(name, {
    ...input,
    ...(change && { confirm: true }),
  });
  expect(result).toMatchObject(output);
  expect(fake.changes).toEqual(
    change ? [{ method: "POST", body: null, ...change }] : [],
  );
});

test("a picture comes back as a file, and one that's too large says so", async () => {
  expect(await call("take_snapshot", { camera: "front" })).toEqual({
    camera: "Front Door",
    file: {
      name: "Front-Door.jpg",
      mimeType: "image/jpeg",
      base64: Buffer.from(PICTURE).toString("base64"),
    },
  });

  const large = new Uint8Array(3_000_001);
  large.set(PICTURE);
  fake.state.picture = large;
  expect(await refusalOf(call("take_snapshot", { camera: "front" }))).toBe(
    "invalid_input: Front-Door.jpg is 3.1 MB. The limit is 3 MB. Ask for a smaller width.",
  );
  fake.state.picture = new Uint8Array([1, 2]);
  expect(await refusalOf(call("take_snapshot", { camera: "front" }))).toBe(
    "upstream: UniFi Protect didn't send a picture.",
  );
});

test("opening the speaker needs confirming, and gives an address that works at home", async () => {
  const camera = "Front Door";
  expect(await refusalOf(call("open_talkback", { camera }))).toStartWith(
    "confirmation_required",
  );
  expect(await call("open_talkback", { camera, confirm: true })).toMatchObject({
    camera,
    url: "wss://127.0.0.1:7443/ws/talkback?camera=cam1",
  });
});

test("the camera controls know what each camera can do", async () => {
  const back = { camera: "Back Door", confirm: true };
  expect(
    await refusalOf(call("move_camera", { ...back, direction: "up" })),
  ).toBe("invalid_input: Back Door can't pan or tilt.");
  expect(await call("set_spotlight", { ...back, state: "off" })).toEqual({
    camera: "Back Door",
    feature: "status light",
    state: "off",
  });
  await call("move_camera", {
    camera: "Front Door",
    direction: "home",
    confirm: true,
  });
  expect(fake.changes).toEqual([
    {
      method: "PATCH",
      path: "cameras/cam2",
      body: { ledSettings: { isEnabled: false } },
    },
    { method: "POST", path: "cameras/cam1/ptz/goto/-1", body: null },
  ]);
});

test("a part of a name is enough to read, not to change", async () => {
  expect(await refusalOf(call("get_camera", { name: "door" }))).toBe(
    'ambiguous: More than one camera "door": Front Door (cam1), Back Door (cam2).',
  );
  expect(
    await refusalOf(call("turn_off_light", { light: "Por", confirm: true })),
  ).toBe('not_found: No light "Por".');
  expect(fake.changes).toEqual([]);
});

test("detections can be smart ones, and a time that makes no sense is refused", async () => {
  expect(await call("list_detections", { type: "smart" })).toMatchObject({
    events: [{ id: "e3" }],
  });
  expect(
    await call("list_events", { since: "2020-01-01", limit: 1 }),
  ).toMatchObject({ events: [{ id: "e4" }] });
  expect(await refusalOf(call("list_events", { since: "soon" }))).toStartWith(
    "invalid_input",
  );
});

test("no tool returns a secret, even in full", async () => {
  for (const { inputSchema, effect, name } of protect.tools) {
    if (effect !== "read" || name === "protect_take_snapshot") continue;
    const { input } = protectCases.find(({ tool }) => tool === name) ?? {};
    const full = "full" in (inputSchema.properties ?? {}) && { full: true };
    const result = await call(
      name.replace("protect_", ""),
      { ...input, ...full },
      { apiKey: PROTECT_KEY },
    );
    expect(JSON.stringify(result)).not.toContain(HIDE_ME);
  }
});

test("calls share a session, and sign in again once when it ends", async () => {
  fake.state.session = "someone-else";
  await Promise.all([call("list_cameras"), call("list_lights")]);
  await call("list_cameras");
  expect(fake.state.signIns).toBe(1);

  fake.state.session = "ended";
  await call("turn_off_light", { light: "Porch", confirm: true });
  expect(fake.state.signIns).toBe(2);
  expect(fake.changes).toHaveLength(1);

  // A user who may only look: the refusal is final, and nothing loops.
  fake.state.isReadOnly = true;
  expect(
    await refusalOf(call("turn_off_light", { light: "Porch", confirm: true })),
  ).toBe("unauthorized: UniFi Protect doesn't let this user do that.");
  expect(fake.state.signIns).toBe(3);
});

test("signing in explains what's wrong, and asks only once", async () => {
  expect(await refusalOf(call("get_nvr", {}, { password: "wrong" }))).toBe(
    "unauthorized: The UniFi console rejected the username or password.",
  );
  expect(fake.state.signIns).toBe(1);

  const another = { address: `${fake.address}/` };
  fake.state.signInStatus = 429;
  expect(await refusalOf(call("get_nvr", {}, another))).toStartWith(
    "rate_limited:",
  );
  fake.state.signInStatus = 499;
  expect(await refusalOf(call("get_nvr", {}, another))).toContain(
    "second factor",
  );

  fake.state.signInStatus = 200;
  fake.state.needsCsrfToSignIn = true;
  expect(await call("get_nvr", {}, another)).toMatchObject({ name: "House" });
  expect(await protect.status(context(another))).toEqual({
    console: "House",
    version: "7.1.0",
    cameras: "2",
    localUser: "agent",
  });
});

/** What a connection with only the key can't do, as each tool says it. */
const NEED_LOCAL_USER = {
  list_events: "read events",
  list_detections: "read events",
  get_event: "read events",
  list_doorlocks: "see smart locks",
  get_doorlock: "see smart locks",
  list_groups: "see permission groups",
  get_group: "see permission groups",
  list_ringtones: "see ringtones",
  set_infrared: "set a camera's infrared light",
  set_spotlight: "switch a camera's light",
  move_camera: "turn a camera left",
};

test("with only the key, everything works but what the official API hasn't got", async () => {
  for (const { tool, input, change } of [...protectCases, ...protectKeyCases]) {
    const name = tool.replace("protect_", "");
    const toDo = Object.entries(NEED_LOCAL_USER).find(
      ([each]) => each === name,
    )?.[1];
    const said = await refusalOf(
      callWithKey(name, { ...input, ...(change && { confirm: true }) }),
    );
    expect({ name, said }).toEqual({
      name,
      said: toDo
        ? `missing_key: An API key isn't enough to ${toDo}. That takes a local user as well: add the username and password in UniFi Protect's settings on the Connectors page.`
        : "nothing",
    });
  }
  expect(fake.state.signIns).toBe(0);
});

test.each(protectKeyCases)(
  "$tool takes the key, and says so without one",
  async ({ tool, input, output, change }) => {
    const name = tool.replace("protect_", "");
    const confirmed = { ...input, ...(change && { confirm: true }) };
    const said = await refusalOf(call(name, confirmed));
    expect(said).toStartWith("missing_key: It takes an API key to ");
    expect(fake.changes).toEqual([]);

    if (name === "disarm_alarm") fake.state.armMode.status = "armed";
    if (change) {
      expect(await refusalOf(callWithKey(name, input))).toStartWith(
        "confirmation_required",
      );
      expect(fake.changes).toEqual([]);
    }
    expect(await callWithKey(name, confirmed)).toMatchObject(output);
    expect(fake.changes.slice(-1)).toEqual(
      change ? [{ method: "POST", body: null, ...change }] : [],
    );
  },
);

test("with only the key, status, lists, lights, pictures and the speaker use it", async () => {
  expect(await protect.status(ONLY_KEY)).toEqual({
    console: "House",
    version: "7.4.119",
    cameras: "2",
    localUser: null,
  });
  await callWithKey("turn_on_light", {
    light: "Porch",
    brightness: 100,
    confirm: true,
  });
  await callWithKey("move_camera", {
    camera: "Front Door",
    direction: "home",
    confirm: true,
  });
  expect(fake.changes).toEqual([
    {
      method: "PATCH",
      path: "integration/v1/lights/light1",
      body: { isLightForceEnabled: true, lightDeviceSettings: { ledLevel: 6 } },
    },
    {
      method: "POST",
      path: "integration/v1/cameras/cam1/ptz/goto/-1",
      body: null,
    },
  ]);
  expect(
    await callWithKey("open_talkback", { camera: "Front Door", confirm: true }),
  ).toEqual({
    camera: "Front Door",
    url: "rtp://192.0.2.20:7004",
    hint: "Send opus audio with 24000 samples a second to this address, from the home network.",
  });

  for (const [width, isLarge] of [
    [undefined, true],
    [1280, true],
    [640, false],
  ] as const) {
    const input = { camera: "Front Door", ...(width && { width }) };
    expect(await callWithKey("take_snapshot", input)).toMatchObject({
      camera: "Front Door",
      file: { base64: Buffer.from(PICTURE).toString("base64") },
    });
    expect(fake.state.wasLarge).toBe(isLarge);
  }
  expect(
    await refusalOf(callWithKey("take_snapshot", { camera: "Back Door" })),
  ).toBe("upstream: UniFi Protect can't reach that camera.");
  expect(fake.state.signIns).toBe(0);
});

test("with both, the key makes the changes it can, and status tries both", async () => {
  const both = { apiKey: PROTECT_KEY };
  expect(await call("list_cameras", {}, both)).toMatchObject({
    cameras: [{ name: "Front Door", marketName: "G4 PTZ" }, {}],
  });
  await call("turn_off_light", { light: "Porch", confirm: true }, both);
  await call(
    "move_camera",
    { camera: "Front Door", direction: "up", confirm: true },
    both,
  );
  expect(fake.changes.map(({ path }) => path)).toEqual([
    "integration/v1/lights/light1",
    "cameras/cam1/move",
  ]);

  expect(await protect.status(context(both))).toMatchObject({
    localUser: "agent",
  });
  const statusOf = (fields: Record<string, string>) =>
    refusalOf(protect.status(context(fields)));
  expect(await statusOf({ apiKey: "wrong" })).toStartWith(
    "unauthorized: UniFi Protect rejected the API key.",
  );
  expect(await statusOf({ ...both, password: "wrong" })).toBe(
    "unauthorized: The UniFi console rejected the username or password.",
  );
  fake.state.officialStatus = 403;
  expect(await statusOf(both)).toBe(
    "unauthorized: UniFi Protect doesn't let this API key do that.",
  );
});

test("a connection without a key or a whole user says what's missing", async () => {
  const { username, password } = PROTECT_LOGIN;
  const statusOf = (fields: Record<string, string>) =>
    refusalOf(protect.status(saved(fields)));
  expect(await statusOf({})).toBe(
    "missing_key: No protect API key yet. Add it on the Connectors page.",
  );
  expect(await statusOf({ apiKey: PROTECT_KEY, username })).toBe(
    "missing_key: No protect password yet. Add it on the Connectors page.",
  );
  expect(await statusOf({ password })).toBe(
    "missing_key: No protect local username yet. Add it on the Connectors page.",
  );
});

test("an alarm that isn't armed after all says what changed anyway", async () => {
  fake.state.refusesToArm = true;
  expect(
    await refusalOf(
      callWithKey("arm_alarm", { profile: "Away", confirm: true }),
    ),
  ).toEndWith(
    " The alarm uses this profile from now on, whether it's armed or not.",
  );
});

test("toggling a light says which way it goes", async () => {
  expect(await previewOf("toggle_light", { light: "Porch" })).toBe(
    "Porch is off now. This would turn it on.",
  );
});

test("the alarm says what's on now, and only one is armed at a time", async () => {
  expect(await previewOf("arm_alarm", { profile: "Away" })).toBe(
    'The alarm is off now. This would arm "Away", 60 seconds later.',
  );
  expect(await previewOf("disarm_alarm", {})).toBe(
    "The alarm is off now. Nothing would change.",
  );
  expect(await callWithKey("disarm_alarm", { confirm: true })).toEqual({
    profile: null,
    state: "off",
  });
  expect(fake.changes).toEqual([]);

  expect(
    await callWithKey("arm_alarm", { profile: "Away", confirm: true }),
  ).toEqual({ profile: "Away", state: "arming" });
  expect(fake.changes).toEqual([
    {
      method: "PATCH",
      path: "integration/v1/arm-profiles/settings",
      body: { armProfileId: "arm1" },
    },
    { method: "POST", path: "integration/v1/arm-profiles/enable", body: null },
  ]);

  const now = '"Away" is on';
  expect(await previewOf("arm_alarm", { profile: "arm1" })).toBe(
    `Now: ${now}. Nothing would change.`,
  );
  expect(
    await refusalOf(
      callWithKey("arm_alarm", { profile: "Night", confirm: true }),
    ),
  ).toBe(`invalid_input: ${now}, and only one can be armed. Disarm it first.`);
  expect(await previewOf("disarm_alarm", {})).toBe(
    `Now: ${now}. This would turn "Away" off. Nobody hears about a break-in from it after that.`,
  );
  fake.state.armMode.status = "breach";
  expect(await callWithKey("list_alarm_profiles")).toMatchObject({
    profiles: [{ state: "alarm" }, { state: "off", since: null }],
  });
  expect(fake.changes).toHaveLength(2);
});

test("an approval to turn the alarm off survives the end of the delay", async () => {
  // It only counts while the preview is word for word the same.
  const { armMode } = fake.state;
  const soon = Date.parse("2026-01-01T00:01:00Z");
  Object.assign(armMode, {
    status: "arming",
    armProfileId: "arm1",
    willBeArmedAt: soon,
  });
  const before = await previewOf("disarm_alarm", {});
  expect(before).toStartWith('Now: "Away" is on. This would turn "Away" off.');
  Object.assign(armMode, { status: "armed", armedAt: soon });
  expect(await previewOf("disarm_alarm", {})).toBe(before);
  // That it has gone off is news, so it has to be asked again.
  armMode.status = "breach";
  expect(await previewOf("disarm_alarm", {})).toStartWith(
    'Now: "Away" has gone off, and is still on.',
  );
});

test("an alarm that another app keeps can have several on", async () => {
  fake.state.hasExternalAlarm = true;
  expect(await callWithKey("list_alarm_profiles")).toMatchObject({
    profiles: [
      { name: "Away", state: "armed" },
      { name: "Garage", state: "alarm" },
      { name: "Night", state: "off", delaySeconds: 30 },
    ],
  });
  expect(await refusalOf(callWithKey("disarm_alarm", { confirm: true }))).toBe(
    'ambiguous: More than one alarm profile is on: "Away", "Garage". Say which.',
  );
  await callWithKey("disarm_alarm", { profile: "Garage", confirm: true });
  await callWithKey("arm_alarm", { profile: "Night", confirm: true });
  expect(fake.changes.map(({ path }) => path)).toEqual([
    "integration/v1/external/arm-profiles/ext2/actions/disarm",
    "integration/v1/external/arm-profiles/ext3/actions/arm",
  ]);
});

test("a doorbell's message and a chime's volume show what is there now", async () => {
  expect(
    await previewOf("set_doorbell_message", {
      camera: "Front Door",
      ready: "do-not-disturb",
      minutes: 1,
    }),
  ).toBe(
    'The screen of Front Door shows "Back at five" now. It would show "Do not disturb" for 1 minute, for everyone at the door.',
  );
  const before = Date.now();
  await callWithKey("set_doorbell_message", {
    camera: "Back Door",
    ready: "leave-package",
    minutes: 60,
    confirm: true,
  });
  const { type, resetAt } = Object(fake.changes[0]?.body).lcdMessage;
  expect(type).toBe("LEAVE_PACKAGE_AT_DOOR");
  expect(resetAt - before).toBeWithin(3_599_000, 3_605_000);
  for (const input of [{}, { text: "a", ready: "leave-package" }]) {
    expect(
      await refusalOf(
        callWithKey("set_doorbell_message", { camera: "Back Door", ...input }),
      ),
    ).toStartWith("invalid_input");
  }

  expect(
    await previewOf("set_chime_volume", { chime: "Kitchen", volume: 0 }),
  ).toBe(
    "The volume of Kitchen.\nWhen Front Door rings: 80% becomes 0%\nWhen Back Door rings: 50% becomes 0%\nNobody hears the doorbell from it then.",
  );
  expect(
    await refusalOf(
      callWithKey("set_chime_volume", {
        chime: "Attic",
        volume: 5,
        confirm: true,
      }),
    ),
  ).toBe("not_found: Attic doesn't ring for any doorbell.");
});
