import { HIDE_ME } from "./hide-me";

/** What the fake Home Assistant knows. */

const entity = (entity_id: string, state: string, friendly_name: string) => ({
  entity_id,
  state,
  attributes: { friendly_name },
});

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
];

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
  { domain: "automation", services: { trigger: {} } },
  { domain: "lock", services: { unlock: { name: "Unlock" } } },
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
];

export const LOGBOOK = [
  {
    when: "2026-12-24T09:00:00+00:00",
    name: "Front door",
    message: "was locked",
    entity_id: "lock.front_door",
  },
];

export const ERROR_LOG = "first line\nsecond line\nthird line\n";

/** The smallest thing that starts like a JPEG. */
export const PICTURE = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
