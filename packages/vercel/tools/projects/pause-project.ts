import { z } from "zod";
import { planPause } from "../../operations/changes/projects";
import { defineVercelChange } from "../../vercel-tool";
import { projectRef } from "../inputs";

export const pauseProjectTool = defineVercelChange({
  name: "vercel_pause_project",
  description:
    "Take a whole Vercel project offline until it's unpaused. Without confirm: true, it shows which addresses stop working.",
  effect: "destructive",
  careful: "Takes a site offline",
  input: z.strictObject({ project: projectRef }),
  action: ({ project }) => `take the project ${project} offline`,
  plan: ({ project }, context) => planPause(context, project),
});
