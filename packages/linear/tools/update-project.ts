import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { updateProject } from "../operations/update-project";
import { description, hasChanges, projectRef, text } from "./inputs";

export const updateProjectTool = defineLinearTool({
  name: "linear_update_project",
  description:
    "Change a Linear project's name, description, state or target date. Replaces what was there, and leaves alone what you don't send. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z
    .strictObject({
      project: projectRef,
      name: text().optional().describe("The new name."),
      description,
      state: text()
        .optional()
        .describe(
          "A project status by name or UUID, or a type such as started when only one status has it.",
        ),
      targetDate: z.iso
        .date()
        .optional()
        .describe("The new target date, as YYYY-MM-DD."),
    })
    .refine(
      hasChanges("project"),
      "Nothing to change. Send a name, description, state or targetDate.",
    ),
  privateInputs: ["description"],
  action: ({ project }) => `update project "${project}"`,
  run: ({ project, ...changes }, { client }) =>
    updateProject(client, project, changes),
});
