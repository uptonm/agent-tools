import type { HomeBoxConnector } from "@agent-tools/internal";
import { isNetwork, isSurelyNetwork } from "./client";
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
      "Restart devices and ports",
      "Block and unblock devices",
      "Let guests in and make vouchers",
    ],
  },
  runsOn: "home-box",
  access: parts,
  fields,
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
  },
  find: {
    addressOn: (host) => `https://${host}`,
    isAt: isNetwork,
    isSurelyAt: isSurelyNetwork,
  },
  tools: parts.flatMap(({ tools }) => tools),
  status: async (context) => checkStatus(await connect(context)),
};
