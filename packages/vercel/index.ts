import type { Connector } from "@agent-tools/internal";
import { connect, fields } from "./connect";
import { connection } from "./connection";
import { checkStatus } from "./operations/status";
import { getDeploymentTool } from "./tools/get-deployment";
import { getDomainTool } from "./tools/get-domain";
import { getProjectTool } from "./tools/get-project";
import { listDeploymentEventsTool } from "./tools/list-deployment-events";
import { listDeploymentsTool } from "./tools/list-deployments";
import { listDomainsTool } from "./tools/list-domains";
import { listProjectsTool } from "./tools/list-projects";

export const vercel: Connector = {
  service: "vercel",
  label: "Vercel",
  about: "websites, deployments and their domains",
  cardText: "Projects, deploys and logs.",
  group: "infrastructure",
  abilities: {
    look: ["See projects and domains", "See deployments and why one failed"],
    change: [],
  },
  runsOn: "hosted",
  access: "read",
  fields,
  connection,
  tools: [
    listProjectsTool,
    getProjectTool,
    listDeploymentsTool,
    getDeploymentTool,
    listDeploymentEventsTool,
    listDomainsTool,
    getDomainTool,
  ],
  status: async (context) => checkStatus(await connect(context)),
};
