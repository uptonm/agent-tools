import type { HomeBoxConnector } from "@agent-tools/internal";
import { connect, fields } from "./connect";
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
  runsOn: "home-box",
  fields,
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
