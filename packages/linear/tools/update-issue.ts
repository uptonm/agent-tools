import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { updateIssue } from "../operations/update-issue";
import {
  assignee,
  description,
  hasChanges,
  issueRef,
  priority,
  text,
} from "./inputs";

export const updateIssueTool = defineLinearTool({
  name: "linear_update_issue",
  description:
    "Change a Linear issue's title, description, assignee, priority or state. Replaces what was there, and leaves alone what you don't send. Needs confirm: true.",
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
        .describe("The name or UUID of one of the states of the issue's team."),
    })
    .refine(
      hasChanges("issue"),
      "Nothing to change. Send a title, description, assignee, priority or state.",
    ),
  privateInputs: ["description"],
  action: ({ issue }) => `update issue ${issue}`,
  run: ({ issue, ...changes }, { client }) =>
    updateIssue(client, issue, changes),
});
