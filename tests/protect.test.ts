import { afterAll, beforeEach, expect, test } from "bun:test";
import type { ToolContext } from "@agent-tools/internal";
import { protect } from "@agent-tools/protect";
import { PICTURE, PROTECT_LOGIN, startFakeProtect } from "./fake-protect";
import { HIDE_ME } from "./hide-me";
import { protectCases } from "./protect-cases";

const fake = startFakeProtect();
beforeEach(() => fake.reset());
afterAll(() => fake.stop());

const context = (fields: Record<string, string> = {}): ToolContext => ({
  userId: "user_owner",
  keys: {
    read: async () => ({ address: fake.address, ...PROTECT_LOGIN, ...fields }),
  },
});

function call(name: string, input: object = {}, fields = {}) {
  const tool = protect.tools.find((each) => each.name === `protect_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  return tool.run(input, context(fields));
}

const refusalOf = (running: Promise<unknown>) =>
  running.then(
    () => "nothing",
    ({ code, message }) => `${code}: ${message}`,
  );

test("the cases cover every tool, and what changes something is destructive", () => {
  const tested = protectCases.map(({ tool }) => tool);
  expect(
    [...tested, "protect_take_snapshot", "protect_open_talkback"].sort(),
  ).toEqual(protect.tools.map(({ name }) => name).sort());

  const destructive = protectCases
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
    const result = await call(name.replace("protect_", ""), {
      ...input,
      ...full,
    });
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
  });
});
