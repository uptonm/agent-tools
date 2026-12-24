import { z } from "zod";
import { planProjectUpdate } from "../../operations/changes/projects";
import { defineVercelChange } from "../../vercel-tool";
import {
  buildSettings,
  hasChanges,
  projectName,
  projectRef,
  text,
} from "../inputs";

export const updateProjectTool = defineVercelChange({
  name: "vercel_update_project",
  description:
    "Change a Vercel project's name or how it's built. Leaves alone what you don't send. Send an empty text to go back to Vercel's own choice. Without confirm: true, it shows what is there now.",
  effect: "destructive",
  careful: "Can break a site",
  input: z
    .strictObject({
      project: projectRef,
      name: projectName.optional().describe("The new name."),
      ...buildSettings,
      nodeVersion: text()
        .regex(/^\d+\.x$/, "Must be a version such as 24.x.")
        .optional()
        .describe("The Node.js version, such as 24.x."),
    })
    .refine(hasChanges, "Nothing to change. Send a name or a setting."),
  action: ({ project }) => `change the project ${project}`,
  plan: ({ project, ...settings }, context) =>
    planProjectUpdate(context, project, settings),
});
