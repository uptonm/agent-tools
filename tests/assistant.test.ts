import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { assistant } from "@agent-tools/assistant";
import { ASSISTANT_TOKEN, startFakeHomeAssistant } from "./fake-home-assistant";
import { PICTURE } from "./fake-home-assistant-data";
import { HIDE_ME } from "./hide-me";

let fake: ReturnType<typeof startFakeHomeAssistant>;
let initial: typeof fake.state;

beforeAll(() => {
  fake = startFakeHomeAssistant();
  initial = { ...fake.state };
});
afterAll(() => fake.stop());
beforeEach(() => {
  fake.calls.length = 0;
  Object.assign(fake.state, initial, { failing: new Map() });
});

function call(name: string, input: object = {}) {
  const tool = assistant.tools.find(
    (each) => each.name === `assistant_${name}`,
  );
  if (!tool) throw new Error(`No tool ${name}.`);
  const confirm = tool.effect === "read" ? {} : { confirm: true };
  // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it needs.
  return tool.run({ ...input, ...confirm }, context) as Promise<any>;
}

const context = {
  userId: "user_owner",
  keys: {
    read: async () => ({ address: fake.address, token: ASSISTANT_TOKEN }),
  },
};

/** The services called, with their data. */
const services = () =>
  fake.calls
    .filter(({ method }) => method === "POST")
    .map(({ path, body }) => [path.replace("/api/services/", ""), body]);

const refusal = async (promise: Promise<unknown>): Promise<string> =>
  promise.then(
    () => "It worked.",
    ({ code, message }) => `${code}: ${message}`,
  );

test("anything that changes something is destructive and asks first", async () => {
  const changes = assistant.tools.filter(({ effect }) => effect !== "read");
  expect(changes.map(({ name, effect }) => `${name} ${effect}`)).toEqual([
    "assistant_control_light destructive",
    "assistant_activate_scene destructive",
    "assistant_set_state destructive",
    "assistant_control_switch destructive",
    "assistant_control_climate destructive",
    "assistant_run_script destructive",
    "assistant_call_service destructive",
    "assistant_trigger_automation destructive",
  ]);
  const unlock = { service: "lock.unlock", data: '{"code":"4711"}' };
  const tool = changes.find(({ name }) => name === "assistant_call_service");
  const refused = await refusal(Promise.resolve(tool?.run(unlock, context)));
  expect(refused).toStartWith(
    "confirmation_required: Refusing to call lock.unlock without",
  );
  expect(refused).not.toContain("4711");
  expect(tool?.privateInputs).toEqual(["data"]);
  expect(fake.calls).toEqual([]);
});

test("states are listed by domain and found by any part of a name", async () => {
  expect(await call("list_states")).toHaveLength(11);
  const lights = await call("list_states", { domain: "light" });
  expect(lights).toHaveLength(3);
  expect(await call("search_states", { query: "GATE" })).toEqual([
    { entity_id: "switch.gate", state: "off", friendly_name: "Garden gate" },
    {
      entity_id: "switch.gate_light",
      state: "off",
      friendly_name: "Garden gate light",
    },
  ]);
  const query = { query: "door", domain: "lock" };
  expect(await call("search_states", query)).toHaveLength(1);
  expect(await refusal(call("get_state", { entity: "light.attic" }))).toBe(
    "not_found: Home Assistant has no entity light.attic.",
  );
});

test("a camera's token never comes out", async () => {
  const camera = { entity: "camera.door" };
  fake.state.template = `{{ url }}?token=${HIDE_ME}&width=1`;
  const outputs = [
    await call("list_states", { domain: "camera" }),
    await call("get_state", camera),
    await call("call_service", {
      service: "light.turn_on",
      data: '{"entity_id":"camera.door"}',
    }),
    await call("render_template", { template: "{{ picture }}" }),
  ];
  expect(JSON.stringify(outputs)).not.toContain(HIDE_ME);
  expect(outputs[1].attributes).toEqual({
    friendly_name: "Door camera",
    access_token: "[hidden]",
    entity_picture: "/api/camera_proxy/camera.door?token=[hidden]",
  });
});

test("a light takes a brightness and any kind of color", async () => {
  const light = "Kitchen lamp";
  const on = { light, action: "on" };
  await call("control_light", { ...on, brightness: 59.6, color: "#3050ff" });
  await call("control_light", { ...on, color: "48, 80, 255" });
  await call("control_light", { ...on, color: "Blue" });
  await call("control_light", { light: "light.kitchen", action: "off" });
  const entity_id = "light.kitchen";
  expect(services()).toEqual([
    [
      "light/turn_on",
      { entity_id, brightness_pct: 60, rgb_color: [48, 80, 255] },
    ],
    ["light/turn_on", { entity_id, rgb_color: [48, 80, 255] }],
    ["light/turn_on", { entity_id, color_name: "blue" }],
    ["light/turn_off", { entity_id }],
  ]);
});

test.each([
  ["control_light", { light: "x", action: "off", brightness: 5 }],
  ["control_light", { light: "x", action: "on", brightness: 101 }],
  ["control_light", { light: "x", action: "on", color: "1,2,300" }],
  ["control_light", { light: "x", action: "on", color: "#12" }],
  ["control_climate", { climate: "x" }],
  ["control_climate", { climate: "x", mode: "boil" }],
  ["call_service", { service: "light" }],
  ["call_service", { service: "light.turn_on/../x" }],
  ["call_service", { service: "light.turn_on", data: "[1]" }],
  ["set_state", { entity: "sensor.x", state: "1", attributes: "{" }],
  ["get_history", { entity: "sensor.x", since: "a while" }],
  ["list_calendar_events", { calendar: "calendar.home", start: "soon" }],
  ["list_calendar_events", { calendar: "light.kitchen" }],
])("%s refuses %j before asking Home Assistant", async (name, input) => {
  expect(await refusal(call(name, input))).toStartWith("invalid_input: ");
  expect(fake.calls).toEqual([]);
});

test("a light can be named by a part, but never by one that fits several", async () => {
  await call("control_light", { light: "mirror", action: "toggle" });
  const hall = { light: "hall", action: "on" };
  expect(await refusal(call("control_light", hall))).toBe(
    'ambiguous: More than one light entity "hall": light.hall (Hall ceiling), light.hall_mirror (Hall mirror). Use the entity id.',
  );
  expect(services()).toEqual([
    ["light/toggle", { entity_id: "light.hall_mirror" }],
  ]);
});

test("switches, scenes and scripts need their full name", async () => {
  // "Garden gate" is also a part of another switch's name.
  await call("control_switch", { switch: "garden gate", action: "on" });
  await call("activate_scene", { scene: "scene.movie" });
  await call("run_script", { script: "Good night" });
  const done = [
    ["switch/turn_on", { entity_id: "switch.gate" }],
    ["scene/turn_on", { entity_id: "scene.movie" }],
    ["script/turn_on", { entity_id: "script.good_night" }],
  ];
  expect(services()).toEqual(done);

  expect(
    await refusal(call("control_switch", { switch: "gate", action: "on" })),
  ).toBe(
    'not_found: No switch entity "gate". Did you mean switch.gate (Garden gate), switch.gate_light (Garden gate light)?',
  );
  const refused = await Promise.all([
    refusal(call("activate_scene", { scene: "movie" })),
    refusal(call("run_script", { script: "scene.movie" })),
  ]);
  for (const each of refused) expect(each).toStartWith("not_found: ");
  expect(services()).toEqual(done);
});

test("a thermostat's mode is set first, and half a change is told", async () => {
  const both = { climate: "living", mode: "heat", temperature: 0 };
  const applied = await call("control_climate", both);
  expect(applied.applied).toEqual({ hvac_mode: "heat", temperature: 0 });
  const entity_id = "climate.living_room";
  expect(services()).toEqual([
    ["climate/set_hvac_mode", { entity_id, hvac_mode: "heat" }],
    ["climate/set_temperature", { entity_id, temperature: 0 }],
  ]);
  const message = "Provided temperature 0 is not valid";
  fake.state.failing.set(
    "climate.set_temperature",
    Response.json({ message }, { status: 400 }),
  );
  expect(await refusal(call("control_climate", both))).toBe(
    `invalid_input: The mode is set to heat, but the temperature isn't. Home Assistant refused the input: ${message}`,
  );
});

test("a service call says when it's unknown, failed, or broke something", async () => {
  const data = '{"entity_id":"lock.front_door"}';
  fake.state.after = "unlocked";
  const unlock = { service: "lock.unlock", data };
  expect(await call("call_service", unlock)).toMatchObject([
    { entity_id: "lock.front_door", state: "unlocked" },
  ]);
  fake.state.after = "unavailable";
  expect(await refusal(call("call_service", unlock))).toContain(
    "lock.front_door: unavailable",
  );
  fake.state.failing.set(
    "lock.unlock",
    Response.json({ message: "The lock is jammed" }, { status: 500 }),
  );
  expect(await refusal(call("call_service", unlock))).toBe(
    "upstream: Home Assistant returned 500: The lock is jammed",
  );
  const unknown = { service: "lock.explode" };
  expect(await refusal(call("call_service", unknown))).toStartWith(
    "invalid_input: Home Assistant refused the input.",
  );
});

test("history and the logbook reach from then until now", async () => {
  const input = { entity: "sensor.outside", since: "7d" };
  expect(await call("get_history", input)).toHaveLength(2);
  expect(await call("list_logbook", { since: "2026-12-20" })).toHaveLength(1);
  const [history, logbook] = fake.calls.map(({ path }) => path);
  const start = decodeURIComponent(
    history?.match(/period\/([^?]+)/)?.[1] ?? "",
  );
  const week = 7 * 86_400_000;
  expect(Math.abs(Date.parse(start) + week - Date.now())).toBeLessThan(5_000);
  expect(logbook).toStartWith("/api/logbook/2026-12-20T00%3A00%3A00.000Z?end");
  expect(logbook).not.toContain("entity=");
});

test("calendars show the coming week, and none is an empty list", async () => {
  await call("list_calendar_events", { calendar: "calendar.home" });
  const query = new URL(fake.calls[0]?.path ?? "", fake.address).searchParams;
  const [start = 0, end = 0] = ["start", "end"].map((name) =>
    Date.parse(query.get(name) ?? ""),
  );
  expect(Math.abs(start - Date.now())).toBeLessThan(5_000);
  expect(end - start).toBe(7 * 86_400_000);
  expect(
    await refusal(call("list_calendar_events", { calendar: "calendar.no" })),
  ).toBe("not_found: Home Assistant has no calendar calendar.no.");
  fake.state.hasCalendars = false;
  expect(await call("list_calendars")).toEqual([]);
});

test("a template gives text, or says what's wrong with it", async () => {
  expect(await call("render_template", { template: "{{ 1 }}" })).toEqual({
    text: "It is 21.5 degrees",
  });
  expect(
    await refusal(call("render_template", { template: "{{ broken" })),
  ).toBe(
    "invalid_input: Home Assistant refused the input: Error rendering template: unexpected end of template",
  );
});

test("a picture that's too large is asked for again, smaller", async () => {
  const small = await call("get_camera_snapshot", { camera: "Door" });
  const file = {
    name: "camera.door.jpg",
    mimeType: "image/jpeg",
    base64: Buffer.from(PICTURE).toString("base64"),
  };
  expect(small).toMatchObject({ entity_id: "camera.door", file });
  fake.calls.length = 0;
  fake.state.pictureBytes = 3_000_001;
  const large = await call("get_camera_snapshot", { camera: "Door" });
  expect(large.file).toEqual(file);
  expect(fake.calls.map(({ path }) => path)).toEqual([
    "/api/states",
    "/api/camera_proxy/camera.door",
    "/api/camera_proxy/camera.door?width=1920&height=1080",
  ]);
});

test("the log's end is returned, and a missing log is explained", async () => {
  expect(await call("get_error_log", { lines: 2 })).toEqual({
    log: "second line\nthird line",
    hasMore: true,
  });
  expect((await call("get_error_log")).hasMore).toBe(false);
  fake.state.hasLog = false;
  expect(await refusal(call("get_error_log"))).toStartWith(
    "not_found: Home Assistant keeps no log file here.",
  );
});

test("a token without admin rights is told apart from a bad input", async () => {
  fake.state.isAdmin = false;
  const input = { entity: "sensor.outside", state: "3" };
  expect(await refusal(call("set_state", input))).toBe(
    "unauthorized: Home Assistant rejected the token, or its user isn't allowed to do this.",
  );
});
