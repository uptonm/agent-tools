import { z } from "zod";
import { planUnpause } from "../../operations/changes/projects";
import { defineVercelChange } from "../../vercel-tool";
import { projectRef } from "../inputs";

export const unpauseProjectTool = defineVercelChange({
  name: "vercel_unpause_project",
  description: "Take a paused Vercel project back online. Needs confirm: true.",
  effect: "destructive",
  careful: "Goes live",
  input: z.strictObject({ project: projectRef }),
  action: ({ project }) => `take the project ${project} back online`,
  plan: ({ project }, context) => planUnpause(context, project),
});
