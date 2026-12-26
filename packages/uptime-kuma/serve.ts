import type { ServedConnector } from "@agent-tools/internal";
import { isKuma } from "./client";
import { connect } from "./connect";
import { checkStatus } from "./operations/status";
import { signIn } from "./sign-in";
import { createMaintenanceTool } from "./tools/create-maintenance";
import { createMonitorTool } from "./tools/create-monitor";
import { deleteMaintenanceTool } from "./tools/delete-maintenance";
import { deleteMonitorTool } from "./tools/delete-monitor";
import { getMonitorTool } from "./tools/get-monitor";
import { getPageTool } from "./tools/get-page";
import { getSummaryTool } from "./tools/get-summary";
import { listCertificatesTool } from "./tools/list-certificates";
import { listChecksTool } from "./tools/list-checks";
import { listIncidentsTool } from "./tools/list-incidents";
import { listMaintenancesTool } from "./tools/list-maintenances";
import { listMonitorsTool } from "./tools/list-monitors";
import { listPagesTool } from "./tools/list-pages";
import { pauseMonitorTool } from "./tools/pause-monitor";
import { postIncidentTool } from "./tools/post-incident";
import { removeIncidentTool } from "./tools/remove-incident";
import { resumeMonitorTool } from "./tools/resume-monitor";
import { updateMonitorTool } from "./tools/update-monitor";

export const served: ServedConnector = {
  service: "uptime-kuma",
  find: { addressOn: (host) => `http://${host}:3001`, isAt: isKuma },
  homeApi: {
    device: ({ address = "", acceptSelfSigned }) => ({
      label: "Uptime Kuma",
      address,
      acceptSelfSigned,
    }),
    isAt: isKuma,
    pathOf: (path) => path,
  },
  tools: [
    getSummaryTool,
    listMonitorsTool,
    getMonitorTool,
    listChecksTool,
    listCertificatesTool,
    getPageTool,
    listIncidentsTool,
    listMaintenancesTool,
    createMonitorTool,
    updateMonitorTool,
    pauseMonitorTool,
    resumeMonitorTool,
    deleteMonitorTool,
    listPagesTool,
    postIncidentTool,
    removeIncidentTool,
    createMaintenanceTool,
    deleteMaintenanceTool,
  ],
  status: async (context) => checkStatus((await connect(context)).settings),
  signIn,
};
