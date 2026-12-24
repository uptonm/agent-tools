import { z } from "zod";
import { planCancel } from "../../operations/changes/deployments";
import { defineVercelChange } from "../../vercel-tool";
import { deploymentRef } from "../inputs";

export const cancelDeploymentTool = defineVercelChange({
  name: "vercel_cancel_deployment",
  description:
    "Stop a Vercel deployment that is still being built. Needs confirm: true.",
  effect: "destructive",
  careful: "Stops what's running",
  input: z.strictObject({ deployment: deploymentRef }),
  action: ({ deployment }) => `stop the build of deployment ${deployment}`,
  plan: ({ deployment }, context) => planCancel(context, deployment),
});
