import { HIDE_ME } from "./hide-me";

/** What the fake Home Assistant knows. */

const entity = (entity_id: string, state: string, friendly_name: string) => ({
  entity_id,
  state,
  attributes: { friendly_name },
});

const withMore = (
  entity_id: string,
  state: string,
  friendly_name: string,
  more: Record<string, unknown>,
) => ({ entity_id, state, attributes: { friendly_name, ...more } });

export const createStates = () => [
  entity("light.kitchen", "on", "Kitchen lamp"),
  entity("light.hall", "off", "Hall ceiling"),
  entity("light.hall_mirror", "off", "Hall mirror"),
  entity("switch.gate", "off", "Garden gate"),
  entity("switch.gate_light", "off", "Garden gate light"),
  entity("climate.living_room", "heat", "Living room"),
  entity("scene.movie", "scening", "Movie night"),
  entity("script.good_night", "off", "Good night"),
  entity("lock.front_door", "locked", "Front door"),
  {
    ...entity("camera.door", "idle", "Door camera"),
    attributes: {
      friendly_name: "Door camera",
      access_token: HIDE_ME,
      entity_picture: `/api/camera_proxy/camera.door?token=${HIDE_ME}`,
    },
  },
  entity("sensor.outside", "21.5", "Outside"),
  // Every feature that a list can have, and then only adding.
  withMore("todo.shopping", "2", "Shopping", { supported_features: 127 }),
  withMore("todo.chores", "0", "Chores", { supported_features: 1 }),
  entity("input_boolean.guests", "off", "Guests"),
  withMore("input_number.target", "20.0", "Target", { min: 5, max: 25 }),
  withMore("input_select.mode", "Home", "Mode", { options: ["Home", "Away"] }),
  withMore("input_text.note", "Hello", "Note", { min: 0, max: 10 }),
  withMore("input_text.pin", HIDE_ME, "Pin", { mode: "password" }),
  withMore("text.wifi", HIDE_ME, "Wi-Fi", { mode: "password" }),
  withMore("input_datetime.wake", "07:00:00", "Wake up", {
    has_date: false,
    has_time: true,
  }),
  withMore("automation.leak", "on", "Leak warning", {
    last_triggered: "2026-12-01T08:00:00+00:00",
  }),
  withMore("cover.garage", "closed", "Garage door", {
    supported_features: 15,
    current_position: 0,
    device_class: "garage",
  }),
  withMore("cover.blind", "open", "Blind", { supported_features: 3 }),
  withMore("calendar.home", "off", "Home", { supported_features: 1 }),
  withMore("calendar.holidays", "off", "Holidays", { supported_features: 0 }),
  entity("notify.hall_speaker", "unknown", "Hall speaker"),
];

/** They stay as they are, whatever is changed. */
export const TODO_ITEMS: Record<string, object[]> = {
  "todo.shopping": [
    { summary: "Milk", uid: "item-1", status: "needs_action" },
    { summary: "Milk", uid: "item-2", status: "completed" },
    {
      summary: "Bread",
      uid: "item-3",
      status: "needs_action",
      due: "2026-12-31",
      description: "The dark one",
    },
    { summary: "Eggs", uid: "item-4", status: "needs_action" },
    { summary: "eggs", uid: "item-5", status: "needs_action" },
  ],
  "todo.chores": [],
};

export const CONFIG = {
  version: "2026.12.1",
  location_name: "Test house",
  time_zone: "Europe/Berlin",
  components: ["light", "automation"],
};

const TOGGLES = { turn_on: {}, turn_off: {}, toggle: {} };

export const SERVICES: {
  domain: string;
  services: Record<string, unknown>;
}[] = [
  { domain: "light", services: TOGGLES },
  { domain: "switch", services: TOGGLES },
  {
    domain: "climate",
    services: { set_temperature: {}, set_hvac_mode: {} },
  },
  { domain: "scene", services: { turn_on: {} } },
  { domain: "script", services: { turn_on: {} } },
  { domain: "automation", services: { trigger: {}, ...TOGGLES } },
  {
    domain: "lock",
    services: { unlock: { name: "Unlock" }, lock: {}, open: {} },
  },
  {
    domain: "todo",
    services: { get_items: {}, add_item: {}, update_item: {}, remove_item: {} },
  },
  { domain: "input_boolean", services: TOGGLES },
  { domain: "input_number", services: { set_value: {} } },
  { domain: "input_select", services: { select_option: {} } },
  { domain: "input_text", services: { set_value: {} } },
  { domain: "input_datetime", services: { set_datetime: {} } },
  {
    domain: "cover",
    services: {
      open_cover: {},
      close_cover: {},
      stop_cover: {},
      set_cover_position: {},
    },
  },
  { domain: "calendar", services: { create_event: {} } },
  {
    domain: "notify",
    services: {
      send_message: { name: "Send a notification message" },
      mobile_app_phone: { name: "Send a notification via mobile_app_phone" },
    },
  },
];

export const CALENDAR_EVENTS = [
  {
    summary: "Bins",
    start: { date: "2026-12-28" },
    end: { date: "2026-12-29" },
  },
];

export const HISTORY = [
  {
    entity_id: "sensor.outside",
    state: "20",
    last_changed: "2026-12-24T08:00:00+00:00",
  },
  {
    entity_id: "sensor.outside",
    state: "21.5",
    last_changed: "2026-12-24T09:00:00+00:00",
  },
  // Home Assistant leaves the attributes out when it's asked for less.
  ...["input_text.pin", "text.wifi", "input_text.gone"].map((entity_id) => ({
    entity_id,
    state: HIDE_ME,
    last_changed: "2026-12-24T09:00:00+00:00",
  })),
  {
    entity_id: "input_text.note",
    state: HIDE_ME,
    attributes: { mode: "password" },
    last_changed: "2026-12-24T08:00:00+00:00",
  },
  {
    entity_id: "input_text.note",
    state: "Hello",
    attributes: { mode: "text" },
    last_changed: "2026-12-24T09:00:00+00:00",
  },
];

export const LOGBOOK = [
  {
    when: "2026-12-24T09:00:00+00:00",
    name: "Front door",
    message: "was locked",
    entity_id: "lock.front_door",
  },
  {
    when: "2026-12-24T09:01:00+00:00",
    name: "Pin",
    state: HIDE_ME,
    message: HIDE_ME,
    entity_id: "input_text.pin",
  },
  {
    when: "2026-12-24T09:01:01+00:00",
    name: "Hall ceiling",
    state: "on",
    entity_id: "light.hall",
    context_entity_id: "input_text.pin",
    context_state: HIDE_ME,
    context_message: HIDE_ME,
  },
  {
    when: "2026-12-24T09:02:00+00:00",
    name: "Note",
    state: "Hello",
    entity_id: "input_text.note",
  },
];

export const ERROR_LOG = "first line\nsecond line\nthird line\n";

/** The smallest thing that starts like a JPEG. */
export const PICTURE = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

/** What a template can find out about its areas. */
export const ROOMS = [
  {
    id: "kitchen",
    name: "Kitchen",
    floor: "Downstairs",
    entities: ["light.kitchen", "sensor.outside"],
  },
  { id: "attic", name: "Attic", floor: null, entities: [] },
];
