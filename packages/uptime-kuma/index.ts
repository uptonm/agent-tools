import type { HomeBoxConnector } from "@agent-tools/internal";
import { isKuma } from "./client";
import { connect, fields } from "./connect";
import { connection } from "./connection";
import { checkStatus } from "./operations/status";
import { getMonitorTool } from "./tools/get-monitor";
import { getPageTool } from "./tools/get-page";
import { getSummaryTool } from "./tools/get-summary";
import { listCertificatesTool } from "./tools/list-certificates";
import { listChecksTool } from "./tools/list-checks";
import { listIncidentsTool } from "./tools/list-incidents";
import { listMaintenancesTool } from "./tools/list-maintenances";
import { listMonitorsTool } from "./tools/list-monitors";

export const uptimeKuma: HomeBoxConnector = {
  service: "uptime-kuma",
  label: "Uptime Kuma",
  about: "whether websites and services are up",
  cardText: "Monitors and uptime.",
  group: "infrastructure",
  abilities: {
    look: ["See what's up and what's down", "See certificates and incidents"],
    change: [],
  },
  runsOn: "home-box",
  access: "read",
  fields,
  connection,
  find: { addressOn: (host) => `http://${host}:3001`, isAt: isKuma },
  tools: [
    getSummaryTool,
    listMonitorsTool,
    getMonitorTool,
    listChecksTool,
    listCertificatesTool,
    getPageTool,
    listIncidentsTool,
    listMaintenancesTool,
  ],
  status: async (context) => checkStatus((await connect(context)).settings),
};
