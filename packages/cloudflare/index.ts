import type { Connector } from "@agent-tools/internal";
import { connect, fields } from "./connect";
import { connection } from "./connection";
import { checkStatus } from "./operations/status";
import { tools } from "./tools";

export const cloudflare: Connector = {
  service: "cloudflare",
  label: "Cloudflare",
  about:
    "domains, DNS, tunnels, sites, redirects, firewall rules and email routing",
  cardText: "DNS, tunnels and access.",
  group: "infrastructure",
  abilities: {
    look: [
      "See domains, DNS and certificates",
      "See sites, traffic and tunnels",
      "See who has access",
    ],
    change: [
      "Change DNS, redirects and tunnels",
      "Block visitors and decide who gets in",
      "Publish sites and route email",
    ],
  },
  runsOn: "hosted",
  access: "ask",
  fields,
  connection,
  api: () => import("./api"),
  tools,
  status: async (context) => checkStatus(await connect(context)),
};
