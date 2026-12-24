import { z } from "zod";
import { listDeploymentEvents } from "../operations/list-deployment-events";
import { defineVercelTool } from "../vercel-tool";
import { deploymentRef, limit } from "./inputs";

export const listDeploymentEventsTool = defineVercelTool({
  name: "vercel_list_deployment_events",
  description:
    "List a Vercel deployment's last events, mostly lines of its build log, in order. Shows why a build failed.",
  effect: "read",
  input: z.strictObject({
    deployment: deploymentRef,
    fromStart: z
      .boolean()
      .default(false)
      .describe("List the first events instead of the last."),
    limit: limit(50, 200),
  }),
  run: ({ deployment, ...options }, { client }) =>
    listDeploymentEvents(client, deployment, options),
});
