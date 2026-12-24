import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { assistant } from "@agent-tools/assistant";
import { ROOMS_TEMPLATE } from "../packages/assistant/operations/rooms";
import { ASSISTANT_TOKEN, startFakeHomeAssistant } from "./fake-home-assistant";
import { PICTURE, ROOMS } from "./fake-home-assistant-data";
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

const previewOf = async (name: string, input: object) => {
  const tool = assistant.tools.find(
    (each) => each.name === `assistant_${name}`,
  );
  return (await tool?.describe?.(input, context))?.preview;
};

/** The services called to change something, with their data. */
const services = () =>
  fake.calls
    .filter(
      ({ method, path }) =>
        method === "POST" && !path.includes("return_response"),
    )
    .map(({ path, body }) => [path.replace("/api/services/", ""), body]);

const refusal = async (promise: Promise<unknown>): Promise<string> =>
  promise.then(
    () => "It worked.",
    ({ code, message }) => `${code}: ${message}`,
  );

test("anything that changes something says so and asks first", async () => {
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
    "assistant_add_todo_item write",
    "assistant_update_todo_item destructive",
    "assistant_remove_todo_item destructive",
    "assistant_set_helper destructive",
    "assistant_switch_automation destructive",
    "assistant_create_calendar_event write",
    "assistant_send_notification write",
    "assistant_control_cover destructive",
    "assistant_control_lock destructive",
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
  expect(await call("list_states")).toHaveLength(26);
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
  ["add_todo_item", { list: "x", item: "x", due: "2026-02-31T25:00" }],
  ["add_todo_item", { list: "x", item: "x", due: "tomorrow" }],
  ["update_todo_item", { list: "x", item: "x" }],
  ["control_cover", { cover: "x", action: "position" }],
  ["control_cover", { cover: "x", action: "open", position: 5 }],
  [
    "create_calendar_event",
    { calendar: "x", title: "x", start: "2026-12-31", end: "2026-12-31" },
  ],
  [
    "create_calendar_event",
    { calendar: "x", title: "x", start: "2026-12-31", end: "2027-01-01T10:00" },
  ],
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
  expect(await call("list_logbook", { since: "2026-12-20" })).toHaveLength(4);
  const [history, logbook] = fake.calls.map(({ path }) => path);
  const start = decodeURIComponent(
    history?.match(/period\/([^?]+)/)?.[1] ?? "",
  );
  const week = 7 * 86_400_000;
  expect(Math.abs(Date.parse(start) + week - Date.now())).toBeLessThan(5_000);
  expect(logbook).toStartWith("/api/logbook/2026-12-20T00%3A00%3A00.000Z?end");
  expect(logbook).not.toContain("entity=");
});

test("a password stays hidden in history and in the logbook", async () => {
  const statesOf = async (entity: string) =>
    (await call("get_history", { entity })).map(
      ({ state }: { state: string }) => state,
    );
  expect(await statesOf("input_text.pin")).toEqual(["[hidden]"]);
  expect(await statesOf("text.wifi")).toEqual(["[hidden]"]);
  // Nobody can say any more what this one was.
  expect(await statesOf("input_text.gone")).toEqual(["[hidden]"]);
  // This one was a password only at first.
  expect(await statesOf("input_text.note")).toEqual(["[hidden]", "Hello"]);

  const logbook = await call("list_logbook");
  expect(logbook).toMatchObject([
    { message: "was locked" },
    { name: "Pin", state: "[hidden]" },
    { name: "Hall ceiling", state: "on", context_state: "[hidden]" },
    { name: "Note", state: "Hello" },
  ]);
  expect(JSON.stringify(logbook)).not.toContain(HIDE_ME);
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

test("the rooms come with their floor and what's in them", async () => {
  expect(await call("list_rooms")).toEqual(ROOMS);
  expect(await call("list_rooms", { domain: "light" })).toEqual([
    { ...ROOMS[0], entities: ["light.kitchen"] },
    ROOMS[1],
  ]);
  expect(fake.calls.at(-1)?.body).toEqual({ template: ROOMS_TEMPLATE });
});

const render = (template: string) => call("render_template", { template });

test("a template gives text as it is, or says what's wrong with it", async () => {
  for (const text of ["It is 21.5 degrees", "21.50", "007", "True"]) {
    fake.state.template = text;
    expect(await render("{{ states('sensor.outside') }}")).toEqual({ text });
  }
  expect(await refusal(render("{{ broken"))).toBe(
    "invalid_input: Home Assistant refused the input: TemplateSyntaxError: unexpected end of template",
  );
});

test("a template that looks at a password is refused, however it hides that", async () => {
  // As it comes out of the last of these templates.
  fake.state.template = [...HIDE_ME].reverse().join("");
  for (const template of [
    "{{ states('input_text.pin') }}",
    "{{ states.text.wifi.state }}",
    "{% for each in states.input_text %}{{ each.state }}{% endfor %}",
    "{{ states | map(attribute='state') | list }}",
    "{{ states('input_text.pin') | reverse }}",
  ]) {
    const refused = await refusal(render(template));
    expect(refused).toStartWith("not_allowed: That template looks at ");
    expect(refused).toMatch(/input_text\.pin|text\.wifi/);
    expect(refused).not.toContain(fake.state.template);
  }
  // Neither does an error say it.
  const failed = await refusal(render("{{ states('input_text.pin') | int }}"));
  expect(failed).toStartWith("invalid_input: Home Assistant couldn't work out");
  expect(failed).not.toContain(HIDE_ME);
  // Those that look elsewhere go on working.
  fake.state.template = "off";
  for (const template of [
    "{{ states('light.hall') }}",
    "{{ states.light | list }}",
  ]) {
    expect(await render(template)).toEqual({ text: "off" });
  }
});

test("without any password there, a template goes the usual way", async () => {
  const all = [...fake.states];
  const open = all.filter(({ attributes }) => !("mode" in attributes));
  fake.states.splice(0, all.length, ...open);
  try {
    expect(await render("{{ states | list }}")).toEqual({
      text: "It is 21.5 degrees",
    });
    expect(fake.calls.map(({ path }) => path)).toEqual([
      "/api/states",
      "/api/template",
    ]);
    expect(await refusal(render("{{ broken"))).toBe(
      "invalid_input: Home Assistant refused the input: Error rendering template: unexpected end of template",
    );
  } finally {
    fake.states.splice(0, open.length, ...all);
  }
});

test("a template needs a sign-in that still counts", async () => {
  const tool = assistant.tools.find(
    ({ name }) => name === "assistant_render_template",
  );
  const ended = { address: fake.address, token: "ended" };
  const keys = { read: async () => ended };
  const input = { template: "{{ 1 }}" };
  expect(
    await refusal(Promise.resolve(tool?.run(input, { ...context, keys }))),
  ).toStartWith("unauthorized: ");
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

test("lists show their items, all of them or one", async () => {
  const all = await call("list_todo_items");
  expect(all.map(({ name }: { name: string }) => name)).toEqual([
    "Shopping",
    "Chores",
  ]);
  const [done] = await call("list_todo_items", {
    list: "shop",
    status: "done",
  });
  expect(done).toEqual({
    list: "todo.shopping",
    name: "Shopping",
    items: [
      {
        id: "item-2",
        item: "Milk",
        isDone: true,
        due: null,
        description: null,
      },
    ],
  });
});

test("an item is added, changed and removed by what it says", async () => {
  await call("add_todo_item", {
    list: "shopping",
    item: "Butter",
    due: "2026-12-31",
  });
  await call("add_todo_item", {
    list: "todo.shopping",
    item: "Cake",
    due: "2026-12-31T18:30",
    description: "With cream",
  });
  // One that's done has the same text, and isn't the one that's meant.
  await call("update_todo_item", {
    list: "Shopping",
    item: "milk",
    status: "done",
  });
  await call("remove_todo_item", { list: "Shopping", item: "Bread" });
  const entity_id = "todo.shopping";
  expect(services()).toEqual([
    ["todo/add_item", { entity_id, item: "Butter", due_date: "2026-12-31" }],
    [
      "todo/add_item",
      {
        entity_id,
        item: "Cake",
        due_datetime: "2026-12-31T18:30",
        description: "With cream",
      },
    ],
    ["todo/update_item", { entity_id, item: "item-1", status: "completed" }],
    ["todo/remove_item", { entity_id, item: "item-3" }],
  ]);
  expect(
    await previewOf("update_todo_item", {
      list: "Shopping",
      item: "Bread",
      rename: "White bread",
      due: "2027-01-01",
      status: "open",
    }),
  ).toBe(
    '"Bread" in Shopping (todo.shopping)\nText: "Bread" becomes "White bread"\nDue: "2026-12-31" becomes "2027-01-01"',
  );
  expect(
    await previewOf("remove_todo_item", { list: "Shopping", item: "Bread" }),
  ).toBe(
    "Would remove \"Bread\" from Shopping (todo.shopping). It can't be brought back.\nIt's open, due 2026-12-31.\nThe dark one",
  );
});

test.each([
  [
    "add_todo_item",
    { list: "Chores", item: "Dust", due: "2026-12-31" },
    "invalid_input: The list Chores (todo.chores) doesn't let anyone set a due date.",
  ],
  [
    "remove_todo_item",
    { list: "Chores", item: "Dust" },
    "invalid_input: The list Chores (todo.chores) doesn't let anyone delete its items.",
  ],
  [
    "add_todo_item",
    { list: "Shop", item: "Dust" },
    'not_found: No todo entity "Shop". Did you mean todo.shopping (Shopping)?',
  ],
  [
    "remove_todo_item",
    { list: "Shopping", item: "eggs" },
    'ambiguous: More than one item "eggs" in Shopping (todo.shopping). Use its ID, from assistant_list_todo_items.',
  ],
  [
    "remove_todo_item",
    { list: "Shopping", item: "Caviar" },
    'not_found: No item "Caviar" in Shopping (todo.shopping). assistant_list_todo_items has them.',
  ],
  [
    "set_helper",
    { helper: "Guests", value: "maybe" },
    "invalid_input: Guests (input_boolean.guests) takes on or off.",
  ],
  [
    "set_helper",
    { helper: "Target", value: "26" },
    "invalid_input: Target (input_number.target) takes a number from 5 to 25.",
  ],
  [
    "set_helper",
    { helper: "Mode", value: "Gone" },
    "invalid_input: Mode (input_select.mode) takes one of: Home, Away.",
  ],
  [
    "set_helper",
    { helper: "Note", value: "Far too long" },
    "invalid_input: Note (input_text.note) takes a text of 0 to 10 letters.",
  ],
  [
    "set_helper",
    { helper: "Wake up", value: "2026-12-31" },
    "invalid_input: Wake up (input_datetime.wake) takes a value like 18:30.",
  ],
  [
    "set_helper",
    { helper: "light.kitchen", value: "on" },
    'not_found: No input_boolean or input_number or input_select or input_text or input_datetime entity "light.kitchen".',
  ],
  [
    "control_cover",
    { cover: "Blind", action: "stop" },
    "invalid_input: Blind (cover.blind) can't do this: stop.",
  ],
  [
    "control_lock",
    { lock: "Front door", action: "open" },
    "invalid_input: Front door (lock.front_door) can only lock and unlock.",
  ],
  [
    "create_calendar_event",
    {
      calendar: "Holidays",
      title: "Off",
      start: "2026-12-31",
      end: "2027-01-01",
    },
    "invalid_input: Holidays (calendar.holidays) doesn't take new events from Home Assistant.",
  ],
  [
    "send_notification",
    { target: "phone", message: "Hello" },
    'not_found: Home Assistant can\'t send to "phone". assistant_list_notification_targets has what it can.',
  ],
])(
  "%s with %j says what's wrong and changes nothing",
  async (name, input, said) => {
    expect(await refusal(call(name, input))).toBe(said);
    expect(services()).toEqual([]);
  },
);

test("a helper is set with its own service, and a password is never shown", async () => {
  const set = (helper: string, value: string) =>
    call("set_helper", { helper, value });
  await set("Guests", "On");
  await set("Target", "21.5");
  await set("Mode", "Away");
  await set("Note", "Bye");
  await set("Wake up", "06:30");
  expect(services()).toEqual([
    ["input_boolean/turn_on", { entity_id: "input_boolean.guests" }],
    [
      "input_number/set_value",
      { entity_id: "input_number.target", value: 21.5 },
    ],
    [
      "input_select/select_option",
      { entity_id: "input_select.mode", option: "Away" },
    ],
    ["input_text/set_value", { entity_id: "input_text.note", value: "Bye" }],
    [
      "input_datetime/set_datetime",
      { entity_id: "input_datetime.wake", time: "06:30" },
    ],
  ]);
  expect(await previewOf("set_helper", { helper: "Mode", value: "Away" })).toBe(
    'Mode (input_select.mode): "Home" becomes "Away". Automations may react to it.',
  );

  const said = await previewOf("set_helper", { helper: "Pin", value: "4711" });
  expect(said).toStartWith("Pin (input_text.pin): It's a password");
  expect(said).not.toContain("4711");
  const helpers = await call("list_helpers");
  expect(helpers).toHaveLength(6);
  const shown = [
    helpers,
    await call("get_state", { entity: "input_text.pin" }),
  ];
  expect(JSON.stringify([said, ...shown])).not.toContain(HIDE_ME);
});

test("an automation that ran in between can still be switched", async () => {
  // An approval only counts while the preview is word for word the same.
  const leak = fake.states.find(
    ({ entity_id }) => entity_id === "automation.leak",
  );
  if (!leak) throw new Error("There is no such automation.");
  const input = { automation: "Leak warning", action: "off" };
  const before = await previewOf("switch_automation", input);
  const { attributes } = leak;
  const last_triggered = "2026-12-24T17:00:00+00:00";
  Object.assign(leak, { attributes: { ...attributes, last_triggered } });
  try {
    expect(await previewOf("switch_automation", input)).toBe(before);
  } finally {
    leak.attributes = attributes;
  }
});

test("what opens, unlocks or stops warning says how it is now", async () => {
  expect(
    await previewOf("control_cover", { cover: "Garage door", action: "open" }),
  ).toBe(
    "Garage door (cover.garage), a garage, is closed now, at 0%. It opens.",
  );
  expect(
    await previewOf("control_lock", {
      lock: "Front door",
      action: "unlock",
      code: "4711",
    }),
  ).toBe(
    "Front door (lock.front_door) is locked now. It unlocks, and then anyone can open it.",
  );
  expect(
    await previewOf("switch_automation", {
      automation: "Leak warning",
      action: "off",
    }),
  ).toBe(
    "Leak warning (automation.leak) is on now. Then it no longer runs by itself, and stops what it's doing now. If it warns about something, nobody hears about that.",
  );
  expect(services()).toEqual([]);

  await call("control_cover", {
    cover: "Garage door",
    action: "position",
    position: 0,
  });
  await call("control_lock", {
    lock: "Front door",
    action: "unlock",
    code: "4711",
  });
  await call("switch_automation", {
    automation: "automation.leak",
    action: "off",
  });
  expect(services()).toEqual([
    ["cover/set_cover_position", { entity_id: "cover.garage", position: 0 }],
    ["lock/unlock", { entity_id: "lock.front_door", code: "4711" }],
    ["automation/turn_off", { entity_id: "automation.leak" }],
  ]);
});

test("an event and a notification show all that others will read", async () => {
  const event = {
    calendar: "Home",
    title: "Dinner",
    start: "2026-12-31T18:30",
    end: "2026-12-31T21:00",
    location: "The kitchen",
  };
  expect(await previewOf("create_calendar_event", event)).toBe(
    "A new event in Home (calendar.home), for everyone who sees that calendar:\nDinner\nFrom 2026-12-31T18:30 to 2026-12-31T21:00\nAt The kitchen",
  );
  await call("create_calendar_event", event);
  await call("create_calendar_event", {
    calendar: "Home",
    title: "Off",
    start: "2026-12-31",
    end: "2027-01-02",
  });

  expect(await call("list_notification_targets")).toEqual([
    {
      id: "notify.mobile_app_phone",
      name: "Send a notification via mobile_app_phone",
      kind: "service",
    },
    { id: "notify.hall_speaker", name: "Hall speaker", kind: "entity" },
  ]);
  const text = { message: "Come down", title: "Dinner" };
  expect(
    await previewOf("send_notification", { target: "Hall speaker", ...text }),
  ).toBe("To Hall speaker (notify.hall_speaker):\nDinner\nCome down");
  await call("send_notification", { target: "Hall speaker", ...text });
  await call("send_notification", {
    target: "notify.mobile_app_phone",
    message: "Hello",
  });
  expect(services()).toEqual([
    [
      "calendar/create_event",
      {
        entity_id: "calendar.home",
        summary: "Dinner",
        start_date_time: "2026-12-31T18:30",
        end_date_time: "2026-12-31T21:00",
        location: "The kitchen",
      },
    ],
    [
      "calendar/create_event",
      {
        entity_id: "calendar.home",
        summary: "Off",
        start_date: "2026-12-31",
        end_date: "2027-01-02",
      },
    ],
    ["notify/send_message", { entity_id: "notify.hall_speaker", ...text }],
    ["notify/mobile_app_phone", { message: "Hello" }],
  ]);
});
