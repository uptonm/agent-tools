import { z } from "zod";
import { planRedeploy } from "../../operations/changes/deployments";
import { defineVercelChange } from "../../vercel-tool";
import { deploymentRef } from "../inputs";

export const redeployTool = defineVercelChange({
  name: "vercel_redeploy",
  title: "Deploy again",
  description:
    "Build a Vercel deployment again, from the same commit. This is also how a preview goes live: send forProduction. Without confirm: true, it shows the commit, and what's live now.",
  effect: "write",
  careful: "May go live",
  input: z.strictObject({
    deployment: deploymentRef,
    forProduction: z
      .boolean()
      .default(false)
      .describe(
        "Build it for production, also when it was a preview. Left out, it's built for the same environment as before.",
      ),
  }),
  action: ({ deployment, forProduction }) =>
    `build deployment ${deployment} again${forProduction ? " for production" : ""}`,
  plan: ({ deployment, forProduction }, context) =>
    planRedeploy(context, deployment, forProduction),
});
