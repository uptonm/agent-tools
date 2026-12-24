import type { Tool } from "@agent-tools/internal";
import { deploymentTools } from "./deployments";
import { domainTools } from "./domains";
import { envVarTools } from "./env-vars";
import { getDeploymentTool } from "./get-deployment";
import { getDomainTool } from "./get-domain";
import { getProjectTool } from "./get-project";
import { listDeploymentEventsTool } from "./list-deployment-events";
import { listDeploymentsTool } from "./list-deployments";
import { listDomainsTool } from "./list-domains";
import { listProjectsTool } from "./list-projects";
import { projectTools } from "./projects";

export const tools: readonly Tool[] = [
  listProjectsTool,
  getProjectTool,
  listDeploymentsTool,
  getDeploymentTool,
  listDeploymentEventsTool,
  listDomainsTool,
  getDomainTool,
  ...deploymentTools,
  ...projectTools,
  ...envVarTools,
  ...domainTools,
];
