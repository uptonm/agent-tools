import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../linear-tool";
import { CLEARABLE, planIssueUpdate } from "../operations/update-issue";
import {
  assignee,
  clear,
  cycle,
  date,
  description,
  estimate,
  hasChanges,
  issueRef,
  labels,
  priority,
  projectRef,
  text,
} from "./inputs";

export const updateIssueTool = definePreviewedTool({
  name: "linear_update_issue",
  description:
    "Change a Linear issue: its title, description, state, priority, assignee, labels, estimate, project, cycle, parent or due date. Replaces what was there, and leaves alone what you don't send. Without confirm: true, it shows what would change.",
  effect: "destructive",
  alwaysAsks: false,
  input: z
    .strictObject({
      issue: issueRef,
      title: text().optional().describe("The new title."),
      description,
      assignee,
      priority,
      state: text()
        .optional()
        .describe(
          "The name or UUID of one of the states of the issue's team, from linear_list_states.",
        ),
      addLabels: labels
        .optional()
        .describe(
          "Labels to add, by name or UUID, with commas in between. The others stay.",
        ),
      removeLabels: labels
        .optional()
        .describe(
          "Labels to take off, by name or UUID, with commas in between.",
        ),
      estimate,
      project: projectRef.optional(),
      cycle,
      parent: issueRef
        .optional()
        .describe("The issue that this one is a part of, such as ENG-123."),
      dueDate: date.describe("The due date, as YYYY-MM-DD."),
      clear: clear(CLEARABLE),
    })
    .refine(hasChanges("issue"), "Nothing to change. Send at least one field."),
  privateInputs: ["description"],
  action: ({ issue }) => `update issue ${issue}`,
  ...planned(planIssueUpdate),
});
