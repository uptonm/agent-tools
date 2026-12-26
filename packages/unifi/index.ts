import type { HomeBoxConnector } from "@agent-tools/internal";
import { fields } from "./connect";
import { served } from "./serve";

export const unifi: HomeBoxConnector = {
  ...served,
  label: "UniFi",
  about: "the home network: Wi-Fi, connected devices and firewall",
  cardText: "Network, clients and Wi-Fi.",
  group: "infrastructure",
  abilities: {
    look: [
      "See networks and connected devices",
      "See events and alarms",
      "See Wi-Fi and firewall settings",
    ],
    change: [
      "Restart and update devices",
      "Change Wi-Fi, firewall and ports",
      "Block devices and let guests in",
    ],
  },
  readsShow: "whose phone is on your Wi-Fi, and guest codes",
  runsOn: "home-box",
  access: "ask",
  fields,
  api: () => import("./api"),
  keyPage: {
    open: "/network/default/integrations/",
    steps: [
      "Sign in as the console’s owner or as a Super Admin.",
      "Press Create New API Key. Name it Agent Tools, and don’t make it read-only.",
      "Copy the key. UniFi shows it only once.",
    ],
    elsewhere:
      "Not there? Older versions have it under Settings, Control Plane, Integrations.",
    bringsBack: ["apiKey"],
    sameAs: "protect",
  },
};
