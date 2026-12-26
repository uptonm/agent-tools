import type { ApiConfig, ApiGroup } from "@agent-tools/internal/api";

export const groups: readonly ApiGroup[] = [
  {
    name: "sonos/alarms",
    label: "Alarms, clocks and time zones",
    careful: "Changes alarm timing",
    mostIs: "ask",
    note: "Changing the household clock or an alarm can change when the speakers wake you.",
  },
  {
    name: "sonos/playback",
    label: "Playback and transport",
    careful: "Changes what plays",
  },
  {
    name: "sonos/queue",
    label: "Play queues and saved playlists",
    careful: "Changes play queues",
  },
  {
    name: "sonos/media-links",
    label: "Play and queue supplied media links",
    careful: "Plays any link",
    mostIs: "ask",
    note: "These calls can make speakers fetch a supplied media address or change where it plays.",
  },
  {
    name: "sonos/volume",
    label: "Volume and sound in your rooms",
    careful: "Changes speaker sound",
  },
  {
    name: "sonos/library",
    label: "Music library and shares",
    careful: "Changes your library",
  },
  {
    name: "sonos/line-in",
    label: "Line-in audio and routing",
    careful: "Changes what plays",
  },
  {
    name: "sonos/groups",
    label: "Rooms and speaker groups",
    careful: "Changes speaker groups",
  },
  {
    name: "sonos/services",
    label: "Available music services",
    careful: "Changes music services",
  },
  {
    name: "sonos/hardware",
    label: "Speaker setup, TV and buttons",
    careful: "Changes speaker setup",
    mostIs: "ask",
    note: "These calls can reconfigure the speakers and their controls.",
  },
  {
    name: "sonos/system",
    label: "Household settings and sign-ins",
    careful: "Changes who gets in",
    mostIs: "ask",
    note: "These calls reach settings shared by the entire Sonos household.",
  },
  {
    name: "sonos/updates",
    label: "Speaker software updates",
    careful: "Can stop playback",
    mostIs: "ask",
    note: "A software update can restart speakers and interrupt playback.",
  },
  {
    name: "sonos/diagnostics",
    label: "Reports and diagnostics",
    careful: "Sends to other people",
    mostIs: "ask",
    note: "Some reports go to Sonos and contain details about your household.",
  },
];

const groupFor: Readonly<Record<string, string>> = {
  AlarmClock: "alarms",
  AudioIn: "line-in",
  AVTransport: "playback",
  ConnectionManager: "hardware",
  ContentDirectory: "library",
  DeviceProperties: "hardware",
  Diagnostics: "diagnostics",
  GroupManagement: "groups",
  GroupRenderingControl: "volume",
  HTControl: "hardware",
  MusicServices: "services",
  QPlay: "system",
  Queue: "queue",
  RenderingControl: "volume",
  SoftwareUpdates: "updates",
  SystemProperties: "system",
  VirtualLineIn: "line-in",
  ZoneGroupTopology: "groups",
};

const mediaLinks = new Set([
  "/soap/AVTransport/AddMultipleURIsToQueue",
  "/soap/AVTransport/AddURIToSavedQueue",
  "/soap/AVTransport/BecomeGroupCoordinator",
  "/soap/AVTransport/BecomeGroupCoordinatorAndSource",
  "/soap/AVTransport/ChangeCoordinator",
  "/soap/AVTransport/ChangeTransportSettings",
  "/soap/AVTransport/CreateSavedQueue",
  "/soap/AVTransport/RunAlarm",
  "/soap/AVTransport/SetNextAVTransportURI",
  "/soap/AVTransport/StartAutoplay",
  "/soap/ContentDirectory/CreateObject",
  "/soap/Queue/AddMultipleURIs",
  "/soap/Queue/AddURI",
  "/soap/Queue/ReplaceAllTracks",
  "/soap/RenderingControl/RampToVolume",
]);

export const group: ApiConfig["group"] = ({ path }, [tag]) => {
  if (mediaLinks.has(path)) return "sonos/media-links";
  if (
    path === "/soap/AVTransport/EndDirectControlSession" ||
    /^\/soap\/GroupManagement\/(?:Add|Remove)Member$/.test(path)
  ) {
    return "sonos/system";
  }
  if (/^\/soap\/AVTransport\/(?:\w*Queue|\w*Queue\w+)$/.test(path))
    return "sonos/queue";
  if (tag === "AVTransport" && /(?:Alarm|SleepTimer)/.test(path))
    return "sonos/alarms";
  if (tag === "AVTransport" && /(?:Coordinator|Group)/.test(path))
    return "sonos/groups";
  return `sonos/${groupFor[tag ?? ""]}`;
};
