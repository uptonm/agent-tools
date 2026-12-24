import { z } from "zod";
import { planRollback } from "../../operations/changes/deployments";
import { defineVercelChange } from "../../vercel-tool";
import { deploymentRef } from "../inputs";

export const rollBackTool = defineVercelChange({
  name: "vercel_roll_back",
  title: "Roll back production",
  description:
    "Take an earlier production deployment live again on Vercel. New builds then don't go live by themselves until one is promoted. Without confirm: true, it shows what's live now.",
  effect: "destructive",
  careful: "Goes live",
  input: z.strictObject({
    deployment: deploymentRef.describe(
      "The deployment to go back to: its id (dpl_...) or its address.",
    ),
  }),
  action: ({ deployment }) => `go back to deployment ${deployment}`,
  plan: ({ deployment }, context) => planRollback(context, deployment),
});
