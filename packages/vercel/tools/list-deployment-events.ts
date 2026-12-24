import { z } from "zod";
import { listDeploymentEvents } from "../operations/list-deployment-events";
import { defineVercelTool } from "../vercel-tool";
import { deploymentRef, limit } from "./inputs";

export const listDeploymentEventsTool = defineVercelTool({
  name: "vercel_list_deployment_events",
  description:
    "List a Vercel deployment's events from the start, mostly lines of its build log. Shows why a build failed.",
  effect: "read",
  input: z.strictObject({
    deployment: deploymentRef,
    limit: limit(50, 200),
  }),
  run: (input, { client }) =>
    listDeploymentEvents(client, input.deployment, input.limit),
});
