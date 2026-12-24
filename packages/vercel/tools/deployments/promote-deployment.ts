import { z } from "zod";
import { planPromotion } from "../../operations/changes/deployments";
import { defineVercelChange } from "../../vercel-tool";
import { deploymentRef } from "../inputs";

export const promoteDeploymentTool = defineVercelChange({
  name: "vercel_promote_deployment",
  description:
    "Take a Vercel deployment live that was built for production, without building it again. Without confirm: true, it shows what's live now. Vercel needs a moment after it's done.",
  effect: "destructive",
  careful: "Goes live",
  input: z.strictObject({ deployment: deploymentRef }),
  action: ({ deployment }) => `take deployment ${deployment} live`,
  plan: ({ deployment }, context) => planPromotion(context, deployment),
});
