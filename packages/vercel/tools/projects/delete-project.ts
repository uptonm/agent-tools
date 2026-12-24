import { z } from "zod";
import { planProjectRemoval } from "../../operations/changes/projects";
import { defineVercelChange } from "../../vercel-tool";
import { projectRef } from "../inputs";

export const deleteProjectTool = defineVercelChange({
  name: "vercel_delete_project",
  description:
    "Delete a Vercel project for good, with all its deployments, domains and environment variables. The code in its repo stays. Without confirm: true, it shows what would be gone.",
  effect: "destructive",
  careful: "Can't be undone",
  input: z.strictObject({ project: projectRef }),
  action: ({ project }) => `delete the project ${project} for good`,
  plan: ({ project }, context) => planProjectRemoval(context, project),
});
