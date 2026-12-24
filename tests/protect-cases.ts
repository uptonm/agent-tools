import type { ToolCase } from "./tool-case";

const reads: ToolCase[] = [
  {
    tool: "protect_get_nvr",
    output: {
      name: "House",
      version: "7.1.0",
      wifiSettings: { ssid: "Home", password: "[hidden]" },
    },
  },
  {
    tool: "protect_list_cameras",
    output: {
      cameras: [
        { id: "cam1", name: "Front Door", state: "CONNECTED" },
        { id: "cam2", name: "Back Door", state: "DISCONNECTED" },
      ],
    },
  },
  {
    tool: "protect_get_camera",
    input: { name: "front" },
    output: { id: "cam1", channels: [{ id: 0, rtspAlias: "[hidden]" }] },
  },
  {
    tool: "protect_list_lights",
    output: { lights: [{ name: "Porch", isLightOn: false }] },
  },
  {
    tool: "protect_get_light",
    input: { name: "light1" },
    output: { name: "Porch" },
  },
  {
    tool: "protect_list_sensors",
    output: { sensors: [{ name: "Window", isOpened: true }] },
  },
  {
    tool: "protect_get_sensor",
    input: { name: "Window" },
    output: { id: "sensor1" },
  },
  {
    tool: "protect_list_doorlocks",
    output: { doorlocks: [{ name: "Garage", lockStatus: "CLOSED" }] },
  },
  {
    tool: "protect_get_doorlock",
    input: { name: "Garage" },
    output: { credentials: "[hidden]", privateToken: "[hidden]" },
  },
  {
    tool: "protect_list_chimes",
    output: { chimes: [{ name: "Kitchen", volume: 80 }] },
  },
  {
    tool: "protect_get_chime",
    input: { name: "Kitchen" },
    output: { id: "chime1" },
  },
  {
    tool: "protect_list_viewers",
    output: { viewers: [{ name: "Office", liveview: "view1" }] },
  },
  {
    tool: "protect_get_viewer",
    input: { name: "Office" },
    output: { id: "viewer1" },
  },
  { tool: "protect_list_bridges", output: { bridges: [{ name: "Attic" }] } },
  {
    tool: "protect_get_bridge",
    input: { name: "Attic" },
    output: { platform: "mt7621" },
  },
  {
    tool: "protect_list_liveviews",
    output: { liveviews: [{ name: "Everything", layout: 4 }] },
  },
  {
    tool: "protect_get_liveview",
    input: { name: "Everything" },
    output: { id: "view1", slots: [] },
  },
  {
    tool: "protect_list_ringtones",
    output: { ringtones: [{ name: "Traditional", isDefault: true }] },
  },
  {
    tool: "protect_list_users",
    output: { users: [{ name: "Ada", isOwner: true }] },
  },
  {
    tool: "protect_get_user",
    input: { name: "Ada" },
    output: { localUsername: "ada" },
  },
  {
    tool: "protect_list_groups",
    output: { groups: [{ name: "Viewers", type: "preset" }] },
  },
  {
    tool: "protect_get_group",
    input: { name: "Viewers" },
    output: { id: "group1" },
  },
  {
    tool: "protect_list_events",
    output: { events: [{ id: "e4" }, { id: "e3" }, { id: "e2" }] },
  },
  {
    tool: "protect_list_detections",
    input: { camera: "Front Door", since: "1d" },
    output: { events: [{ id: "e1" }] },
  },
  {
    tool: "protect_get_event",
    input: { id: "e3" },
    output: { smartDetectTypes: ["person"] },
  },
];

const changes: ToolCase[] = [
  {
    tool: "protect_move_camera",
    input: { camera: "Front Door", direction: "left" },
    output: { camera: "Front Door", direction: "left" },
    change: {
      path: "cameras/cam1/move",
      body: {
        type: "relative",
        payload: {
          panPos: -1000,
          tiltPos: 0,
          panSpeed: 50,
          tiltSpeed: 50,
          scale: 0,
        },
      },
    },
  },
  {
    tool: "protect_set_infrared",
    input: { camera: "cam1", state: "off" },
    output: { feature: "ir", state: "off" },
    change: {
      method: "PATCH",
      path: "cameras/cam1",
      body: { ispSettings: { irLedMode: "off" } },
    },
  },
  {
    tool: "protect_set_spotlight",
    input: { camera: "Front Door", state: "on" },
    output: { feature: "flood light", state: "on" },
    change: {
      method: "PATCH",
      path: "cameras/cam1",
      body: { ledSettings: { isEnabled: true, floodLed: true } },
    },
  },
  {
    tool: "protect_turn_on_light",
    input: { light: "porch", brightness: 50 },
    output: { light: "Porch", isOn: true, brightness: 50 },
    change: {
      method: "PATCH",
      path: "lights/light1",
      body: {
        lightOnSettings: { isLedForceOn: true },
        lightDeviceSettings: { ledLevel: 3 },
      },
    },
  },
  {
    tool: "protect_turn_off_light",
    input: { light: "Porch" },
    output: { light: "Porch", isOn: false },
    change: {
      method: "PATCH",
      path: "lights/light1",
      body: { lightOnSettings: { isLedForceOn: false } },
    },
  },
  {
    tool: "protect_toggle_light",
    input: { light: "Porch" },
    output: { light: "Porch", isOn: true },
    change: {
      method: "PATCH",
      path: "lights/light1",
      body: { lightOnSettings: { isLedForceOn: true } },
    },
  },
];

/** With a local user: one for each tool that needs no API key, but two. Taking a picture and opening the speaker have tests of their own. */
export const protectCases = [...reads, ...changes];

/** The tools that need an API key. */
export const protectKeyCases: ToolCase[] = [
  {
    tool: "protect_list_alarm_profiles",
    output: {
      profiles: [
        { id: "arm1", name: "Away", state: "off", delaySeconds: 60 },
        { id: "arm2", name: "Night", state: "off", delaySeconds: 0 },
      ],
    },
  },
  {
    tool: "protect_arm_alarm",
    input: { profile: "night" },
    output: { profile: "Night", state: "armed" },
    change: { path: "integration/v1/arm-profiles/enable" },
  },
  {
    tool: "protect_disarm_alarm",
    input: { profile: "Night" },
    output: { profile: "Night", state: "off" },
    change: { path: "integration/v1/arm-profiles/disable" },
  },
  {
    tool: "protect_set_doorbell_message",
    input: { camera: "Front Door", text: "Back at six" },
    output: { camera: "Front Door", shows: "Back at six", minutes: null },
    change: {
      method: "PATCH",
      path: "integration/v1/cameras/cam1",
      body: { lcdMessage: { type: "CUSTOM_MESSAGE", text: "Back at six" } },
    },
  },
  {
    tool: "protect_set_chime_volume",
    input: { chime: "Kitchen", volume: 20, doorbell: "Back Door" },
    output: { chime: "Kitchen", doorbells: ["Back Door"], volume: 20 },
    change: {
      method: "PATCH",
      path: "integration/v1/chimes/chime1",
      body: {
        ringSettings: [
          { cameraId: "cam1", repeatTimes: 1, ringtoneId: "ring1", volume: 80 },
          { cameraId: "cam2", repeatTimes: 1, ringtoneId: "ring1", volume: 20 },
        ],
      },
    },
  },
];
