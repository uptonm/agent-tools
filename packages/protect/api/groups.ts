import type { ApiConfig, ApiGroup } from "@agent-tools/internal/api";

const cameraPrivacy = "Reads show cameras in your home.";

export const groups: readonly ApiGroup[] = [
  { name: "protect/recorder", label: "Recorder", note: cameraPrivacy },
  {
    name: "protect/cameras",
    label: "Cameras",
    note: cameraPrivacy,
    careful: "Changes camera settings",
  },
  {
    name: "protect/streams",
    label: "Camera streams",
    note: `${cameraPrivacy} Stream URLs are private.`,
    careful: "Makes a key",
  },
  {
    name: "protect/views",
    label: "Live views and screens",
    note: cameraPrivacy,
    careful: "Changes what viewers see",
  },
  {
    name: "protect/alarms",
    label: "Alarms and sirens",
    note: "Reads show sensors and alarm settings in your home.",
    careful: "Changes the alarm",
  },
  {
    name: "protect/alarm-profiles",
    label: "Alarm and recording protection",
    mostIs: "ask",
    note: "Reads show when your home is armed. Changes can alter schedules, automations and what cameras record.",
    careful: "Changes alarm protection",
  },
  {
    name: "protect/fobs",
    label: "Fobs, keypads and presence",
    note: "Reads show the presence and recent activity of fobs in your home.",
    careful: "Changes a fob",
  },
  {
    name: "protect/outputs",
    label: "Relay access and alarm outputs",
    mostIs: "ask",
    note: "Changes can open a door or gate attached to a relay, or activate other connected equipment.",
    careful: "Activates connected equipment",
  },
  {
    name: "protect/devices",
    label: "Other Protect devices",
    note: "Reads show devices in your home.",
    careful: "Changes a device",
  },
  {
    name: "protect/people",
    label: "People",
    note: "Reads show accounts that can use Protect.",
  },
  {
    name: "protect/identity",
    label: "Identity access",
    note: "Reads show people enrolled for access with an NFC card or fingerprint.",
  },
  {
    name: "protect/assets",
    label: "Device assets",
    careful: "Changes device assets",
  },
  {
    name: "protect/retail",
    label: "Point of sale",
    note: cameraPrivacy,
    careful: "Records a sale",
  },
];

export const group: ApiConfig["group"] = ({ path }) => {
  if (path.endsWith("/rtsps-stream")) return "protect/streams";
  if (/\/(relays\/[^/]+\/outputs|alarm-hubs\/[^/]+\/outputs)\//.test(path))
    return "protect/outputs";
  if (/^\/v1\/(meta|nvrs)(\/|$)/.test(path)) return "protect/recorder";
  if (/^\/v1\/(cameras|subscribe)(\/|$)/.test(path)) return "protect/cameras";
  if (/^\/v1\/(liveviews|viewers)(\/|$)/.test(path)) return "protect/views";
  if (/^\/v1\/(?:external\/)?arm-profiles(\/|$)/.test(path))
    return "protect/alarm-profiles";
  if (/^\/v1\/fobs(\/|$)/.test(path)) return "protect/fobs";
  if (/^\/v1\/(alarm-manager|alarm-hubs|sirens)(\/|$)/.test(path))
    return "protect/alarms";
  if (
    /^\/v1\/(lights|sensors|relays|speakers|bridges|link-stations|chimes)(\/|$)/.test(
      path,
    )
  )
    return "protect/devices";
  if (/^\/v1\/users(\/|$)/.test(path)) return "protect/people";
  if (/^\/v1\/ulp-users(\/|$)/.test(path)) return "protect/identity";
  if (path.startsWith("/v1/files/")) return "protect/assets";
  if (path.startsWith("/v1/pos/")) return "protect/retail";
  throw new Error(`No Protect group for ${path}.`);
};
