import type { HomeBoxConnector } from "@agent-tools/internal";
import { isSurelyNetwork } from "./client";
import { connect, fields } from "./connect";
import { checkStatus } from "./operations/controller";
import { parts } from "./parts";

export const unifi: HomeBoxConnector = {
  service: "unifi",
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
  access: parts,
  fields,
  find: { addressOn: (host) => `https://${host}`, isAt: isSurelyNetwork },
  tools: parts.flatMap(({ tools }) => tools),
  status: async (context) => checkStatus(await connect(context)),
};
