import type { ServedConnector } from "@agent-tools/internal";
import { isKuma } from "./client";
import { connect } from "./connect";
import { checkStatus } from "./operations/status";
import { signIn } from "./sign-in";
import { getMonitorTool } from "./tools/get-monitor";
import { getPageTool } from "./tools/get-page";
import { getSummaryTool } from "./tools/get-summary";
import { listCertificatesTool } from "./tools/list-certificates";
import { listChecksTool } from "./tools/list-checks";
import { listIncidentsTool } from "./tools/list-incidents";
import { listMaintenancesTool } from "./tools/list-maintenances";
import { listMonitorsTool } from "./tools/list-monitors";

export const served: ServedConnector = {
  service: "uptime-kuma",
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
  signIn,
};
