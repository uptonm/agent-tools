import type { ConnectorCase } from "./connector-cases";
import {
  BESZEL_EMAIL,
  BESZEL_LOG,
  BESZEL_PASSWORD,
  BESZEL_TOKEN,
  STEADY as STEADY_BESZEL,
  startFakeBeszel,
} from "./fake-beszel";
import { startFakeHomeAssistant } from "./fake-home-assistant";
import { ACCESS, REFRESH } from "./fake-home-assistant-sign-in";
import {
  KUMA_HIDDEN,
  KUMA_PASSWORD,
  KUMA_SLUG,
  KUMA_TOKEN,
  KUMA_USERNAME,
  STEADY as STEADY_KUMA,
  startFakeKuma,
} from "./fake-kuma";
import { PROTECT_KEY, PROTECT_LOGIN, startFakeProtect } from "./fake-protect";
import { FAKE_SUBNET, startFakeSonos } from "./fake-sonos";
import { startFakeUnifi, UNIFI_KEY } from "./fake-unifi";
import { HIDE_ME } from "./hide-me";
import { protectCases, protectKeyCases } from "./protect-cases";
import { callsOf } from "./tool-case";
import { unifiCases } from "./unifi-cases";

interface FakeDevice {
  fields: Record<string, string>;
  later?: Record<string, string>;
  connect?: ConnectorCase["connect"];
  stop(): Promise<void>;
}

interface HomeLabCase extends Omit<ConnectorCase, "fields"> {
  /** Starts a fake device. The fields say where it is and how to get in. */
  start(): FakeDevice | Promise<FakeDevice>;
}

/** Fixed, because the CLI and MCP must be asked for the same window. */
const AN_HOUR_AGO = new Date(Date.now() - 3_600_000).toISOString();

const IN_2099 = { start: "2099-01-03T01:00:00Z", end: "2099-01-03T02:00:00Z" };

/** Run by home-box.test.ts, through the compiled CLI and MCP, and the real `serve`. */
export const HOME_LAB_CASES: HomeLabCase[] = [
  {
    service: "assistant",
    start() {
      const { address, signIn, stop } = startFakeHomeAssistant();
      const approve = (page: URL) =>
        Object.fromEntries(signIn.approve(page).searchParams);
      return { fields: { address }, connect: { approve }, stop };
    },
    secrets: [ACCESS, REFRESH],
    privateText: ["door-code-4711", "privately"],
    calls: {
      assistant_list_rooms: { domain: "light" },
      assistant_list_states: { domain: "light" },
      assistant_search_states: { query: "kitchen" },
      assistant_get_state: { entity: "light.kitchen" },
      assistant_set_state: {
        entity: "sensor.outside",
        state: "3",
        attributes: '{"unit":"C"}',
      },
      assistant_control_light: {
        light: "kitchen",
        action: "on",
        brightness: 60,
        color: "#3050ff",
      },
      assistant_control_switch: { switch: "Garden gate", action: "on" },
      assistant_control_climate: {
        climate: "living",
        mode: "heat",
        temperature: 21,
      },
      assistant_activate_scene: { scene: "Movie night" },
      assistant_run_script: { script: "script.good_night" },
      assistant_call_service: {
        service: "lock.unlock",
        data: '{"entity_id":"lock.front_door","code":"door-code-4711"}',
      },
      assistant_list_services: { domain: "lock" },
      assistant_list_events: {},
      assistant_list_calendars: {},
      assistant_list_calendar_events: {
        calendar: "calendar.home",
        start: "-1d",
        end: "30d",
      },
      assistant_render_template: { template: "{{ states('sensor.outside') }}" },
      assistant_get_camera_snapshot: { camera: "camera.door" },
      assistant_get_error_log: { lines: 2 },
      assistant_get_config: {},
      assistant_trigger_automation: { entity: "automation.morning" },
      assistant_get_history: { entity: "sensor.outside", since: "7d" },
      assistant_list_logbook: { since: "7d", entity: "lock.front_door" },
      assistant_list_todo_items: { status: "open" },
      assistant_add_todo_item: { list: "Shopping", item: "Butter" },
      assistant_update_todo_item: {
        list: "Shopping",
        item: "Bread",
        status: "done",
      },
      assistant_remove_todo_item: { list: "todo.shopping", item: "item-4" },
      assistant_list_helpers: {},
      assistant_set_helper: { helper: "Note", value: "privately" },
      assistant_switch_automation: { automation: "Leak warning", action: "on" },
      assistant_create_calendar_event: {
        calendar: "calendar.home",
        title: "Dinner, privately",
        start: "2026-12-31T18:30",
        end: "2026-12-31T21:00",
        description: "Only us, privately",
      },
      assistant_list_notification_targets: {},
      assistant_send_notification: {
        target: "notify.mobile_app_phone",
        message: "Come down, privately",
      },
      assistant_control_cover: {
        cover: "Garage door",
        action: "position",
        position: 20,
      },
      assistant_control_lock: {
        lock: "Front door",
        action: "unlock",
        code: "code-of-the-door",
      },
    },
  },
  {
    service: "beszel",
    start() {
      const { address, stop } = startFakeBeszel();
      return {
        fields: { address, email: BESZEL_EMAIL, password: BESZEL_PASSWORD },
        stop,
      };
    },
    secrets: [BESZEL_PASSWORD, BESZEL_TOKEN],
    privateText: [BESZEL_LOG],
    calls: {
      beszel_get_overview: {},
      beszel_list_systems: { status: "down" },
      beszel_get_system: { system: "boris" },
      beszel_get_metrics: { system: "boris", since: AN_HOUR_AGO, max: 2 },
      beszel_get_disk_health: { system: "boris" },
      beszel_list_containers: { system: "boris", limit: 1 },
      beszel_get_container: { system: "boris", container: "caddy" },
      beszel_get_container_metrics: {
        system: "boris",
        container: "caddy",
        since: AN_HOUR_AGO,
      },
      beszel_get_container_logs: { system: "boris", container: "caddy" },
      beszel_list_alerts: { system: "boris", active: true },
      beszel_list_alert_history: {},
      beszel_create_alert: {
        system: STEADY_BESZEL.system,
        type: "Disk",
        threshold: 90,
      },
      beszel_update_alert: { alert: STEADY_BESZEL.alert, minutes: 5 },
      beszel_delete_alert: { alert: STEADY_BESZEL.alert },
      beszel_list_quiet_hours: {},
      beszel_create_quiet_hours: { system: "boris", ...IN_2099 },
      beszel_delete_quiet_hours: { id: STEADY_BESZEL.quietHours },
      beszel_add_system: { name: STEADY_BESZEL.newSystem, host: "192.0.2.99" },
      beszel_rename_system: { system: STEADY_BESZEL.system, name: "renamed" },
      beszel_pause_system: { system: "boris" },
      beszel_resume_system: { system: STEADY_BESZEL.system },
      beszel_delete_system: { system: STEADY_BESZEL.system },
    },
  },
  {
    service: "uptime-kuma",
    async start() {
      const { address, stop } = await startFakeKuma();
      return {
        fields: {
          address,
          username: KUMA_USERNAME,
          password: KUMA_PASSWORD,
        },
        later: { statusPage: KUMA_SLUG },
        stop,
      };
    },
    secrets: [KUMA_PASSWORD, KUMA_TOKEN, KUMA_HIDDEN],
    calls: {
      "uptime-kuma_get_summary": {},
      "uptime-kuma_list_monitors": { status: "down" },
      "uptime-kuma_get_monitor": { monitor: "Caddy" },
      "uptime-kuma_list_checks": {
        monitor: "caddy",
        since: "2026-07-17T09:21:00Z",
        limit: 1,
      },
      "uptime-kuma_list_certificates": { days: 5 },
      "uptime-kuma_get_page": { slug: KUMA_SLUG },
      "uptime-kuma_list_incidents": {},
      "uptime-kuma_list_maintenances": {},
      "uptime-kuma_list_pages": {},
      "uptime-kuma_create_monitor": {
        name: STEADY_KUMA.newMonitor,
        type: "port",
        address: "192.0.2.5",
        port: 22,
      },
      "uptime-kuma_update_monitor": { monitor: "caddy", interval: 120 },
      "uptime-kuma_pause_monitor": { monitor: "caddy" },
      "uptime-kuma_resume_monitor": { monitor: "caddy" },
      "uptime-kuma_delete_monitor": { monitor: `${STEADY_KUMA.monitor}` },
      "uptime-kuma_post_incident": { title: "Slow", content: "Back soon." },
      "uptime-kuma_remove_incident": {},
      "uptime-kuma_create_maintenance": {
        title: "New disk",
        monitors: "caddy, atlas",
        ...IN_2099,
      },
      "uptime-kuma_delete_maintenance": { id: STEADY_KUMA.maintenance },
    },
  },
  {
    service: "unifi",
    start() {
      const { address, stop } = startFakeUnifi();
      return { fields: { address, apiKey: UNIFI_KEY }, stop };
    },
    secrets: [UNIFI_KEY, HIDE_ME],
    calls: callsOf(unifiCases),
  },
  {
    service: "sonos",
    start() {
      const { stop } = startFakeSonos();
      return { fields: { subnet: FAKE_SUBNET }, stop };
    },
    // Sonos has no key.
    secrets: [],
    calls: {
      sonos_list_players: {},
      sonos_get_player: { room: "kitchen" },
      sonos_list_groups: {},
      sonos_get_group: { room: "Office" },
      sonos_get_now_playing: { room: "Kitchen" },
      sonos_get_volume: { room: "Kitchen" },
      sonos_get_group_volume: { room: "Kitchen" },
      sonos_list_queue: { room: "Kitchen", start: 1, limit: 1 },
      sonos_list_favorites: {},
      sonos_list_playlists: {},
      sonos_get_playlist: { name: "Dinner" },
      sonos_get_play_mode: { room: "Kitchen" },
      sonos_get_sleep_timer: { room: "Kitchen" },
      sonos_get_eq: { room: "Living Room" },
      sonos_browse_library: { category: "albums", limit: 5 },
      sonos_search_library: { category: "tracks", query: "some" },
      sonos_list_music_services: {},
      sonos_list_spotify_accounts: {},
      sonos_list_alarms: {},
      sonos_get_alarm: { id: 7 },
      sonos_set_volume: { room: "Kitchen", level: 12 },
      sonos_set_mute: { room: "Kitchen", state: "on" },
      sonos_set_group_volume: { room: "Kitchen", level: 12 },
      sonos_set_group_mute: { room: "Kitchen", state: "on" },
      sonos_set_play_mode: { room: "Kitchen", repeat: "all", shuffle: "on" },
      sonos_set_sleep_timer: { room: "Kitchen", duration: "30m" },
      sonos_set_eq: { room: "Living Room", bass: 2, nightMode: "on" },
      sonos_enable_alarm: { id: 7 },
      sonos_disable_alarm: { id: 7 },
      sonos_create_alarm: { room: "Office", time: "06:45", volume: 15 },
      sonos_update_alarm: { id: 7, recurrence: "mon,fri" },
      sonos_delete_alarm: { id: 7 },
      sonos_notify: {
        room: "Kitchen",
        url: "https://radio.example/chime.mp3",
        volume: 30,
      },
      sonos_seek: { room: "Kitchen", position: "0:30" },
      sonos_add_to_queue: {
        room: "Kitchen",
        uri: "https://radio.example/song.mp3",
        next: true,
      },
      sonos_play_next: { room: "Kitchen" },
      sonos_play_previous: { room: "Kitchen" },
      sonos_pause: { room: "Kitchen" },
      sonos_play: { room: "Kitchen" },
      sonos_remove_from_queue: { room: "Kitchen", position: 1 },
      sonos_save_queue: { room: "Kitchen", name: "Later" },
      sonos_clear_queue: { room: "Kitchen" },
      sonos_play_uri: { room: "Kitchen", uri: "https://radio.example/live" },
      sonos_play_favorite: { room: "Kitchen", name: "Jazz & Blues" },
      sonos_play_playlist: { room: "Kitchen", name: "Dinner" },
      sonos_play_line_in: { room: "Kitchen" },
      sonos_join_group: { room: "Living Room", target: "Kitchen" },
      sonos_leave_group: { room: "Living Room" },
      sonos_group_all_rooms: { room: "Kitchen" },
      sonos_ungroup_all_rooms: {},
    },
  },
  {
    service: "protect",
    start() {
      const { address, stop } = startFakeProtect();
      const fields = { address, apiKey: PROTECT_KEY };
      return { fields, later: PROTECT_LOGIN, stop };
    },
    secrets: [PROTECT_KEY, PROTECT_LOGIN.password, HIDE_ME],
    privateText: ["Back at six"],
    calls: {
      ...callsOf(protectCases),
      ...callsOf(protectKeyCases),
      protect_take_snapshot: { camera: "Front Door" },
      protect_open_talkback: { camera: "Front Door" },
    },
  },
];
