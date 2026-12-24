import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../linear-tool";
import { CLEARABLE, planProjectUpdate } from "../operations/update-project";
import {
  clear,
  date,
  description,
  hasChanges,
  lead,
  overview,
  projectRef,
  projectState,
  text,
} from "./inputs";

export const updateProjectTool = definePreviewedTool({
  name: "linear_update_project",
  description:
    "Change a Linear project: its name, description, overview, state, lead, start date or target date. Replaces what was there, and leaves alone what you don't send. Without confirm: true, it shows what would change.",
  effect: "destructive",
  alwaysAsks: false,
  input: z
    .strictObject({
      project: projectRef,
      name: text().optional().describe("The new name."),
      description: description.describe(
        "The short description under the name, as plain text.",
      ),
      overview,
      state: projectState,
      lead,
      startDate: date.describe("The new start date, as YYYY-MM-DD."),
      targetDate: date.describe("The new target date, as YYYY-MM-DD."),
      clear: clear(CLEARABLE),
    })
    .refine(
      hasChanges("project"),
      "Nothing to change. Send at least one field.",
    ),
  privateInputs: ["description", "overview"],
  action: ({ project }) => `update project "${project}"`,
  ...planned(planProjectUpdate),
});
