import type { Tool } from "@agent-tools/internal";
import { cancelDeploymentTool } from "./cancel-deployment";
import { deleteDeploymentTool } from "./delete-deployment";
import { promoteDeploymentTool } from "./promote-deployment";
import { redeployTool } from "./redeploy";
import { rollBackTool } from "./roll-back";

export const deploymentTools: readonly Tool[] = [
  redeployTool,
  promoteDeploymentTool,
  rollBackTool,
  cancelDeploymentTool,
  deleteDeploymentTool,
];
