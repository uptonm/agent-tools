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
      "Sign in as the console’s owner or as a Super Admin. Others may not see this page.",
      "Press Create New API Key and name it Agent Tools. A read-only key can’t change anything.",
      "Copy the key. UniFi shows it only once.",
    ],
    elsewhere:
      "On an older version, it's in Network under Settings, Control Plane, Integrations.",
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
