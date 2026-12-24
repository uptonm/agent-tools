import { z } from "zod";
import { getProject } from "../operations/get-project";
import { defineVercelTool } from "../vercel-tool";
import { projectRef } from "./inputs";

export const getProjectTool = defineVercelTool({
  name: "vercel_get_project",
  description:
    "Get one Vercel project: framework, linked repo, its production and preview deployments, and its domains.",
  effect: "read",
  input: z.strictObject({ project: projectRef }),
  run: ({ project }, { client }) => getProject(client, project),
});
