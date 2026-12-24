import { z } from "zod";
import { deploymentStateSchema } from "../operations/deployment-state";
import { listDeployments } from "../operations/list-deployments";
import { defineVercelTool } from "../vercel-tool";
import { limit, projectRef, text } from "./inputs";

export const listDeploymentsTool = defineVercelTool({
  name: "vercel_list_deployments",
  description:
    "List Vercel deployments, newest first, each with its state, environment, commit and creator.",
  effect: "read",
  input: z.strictObject({
    project: projectRef.optional(),
    environment: text()
      .optional()
      .describe("production, preview, or a custom environment."),
    state: deploymentStateSchema.optional().describe("Only this state."),
    limit: limit(20),
  }),
  run: (filter, { client }) => listDeployments(client, filter),
});
