import { z } from "zod";
import { planDeploymentRemoval } from "../../operations/changes/deployments";
import { defineVercelChange } from "../../vercel-tool";
import { deploymentRef } from "../inputs";

export const deleteDeploymentTool = defineVercelChange({
  name: "vercel_delete_deployment",
  description:
    "Delete a Vercel deployment for good. Refuses the one that's live. Needs confirm: true.",
  effect: "destructive",
  careful: "Can't be undone",
  input: z.strictObject({ deployment: deploymentRef }),
  action: ({ deployment }) => `delete deployment ${deployment}`,
  plan: ({ deployment }, context) => planDeploymentRemoval(context, deployment),
});
