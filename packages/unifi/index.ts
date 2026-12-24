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
  runsOn: "home-box",
  access: "ask",
  fields,
};
