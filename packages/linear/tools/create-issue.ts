import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { createIssue } from "../operations/create-issue";
import {
  assignee,
  cycle,
  date,
  description,
  estimate,
  issueRef,
  labels,
  priority,
  projectRef,
  text,
} from "./inputs";

export const createIssueTool = defineLinearTool({
  name: "linear_create_issue",
  description: "Create a Linear issue. Needs confirm: true.",
  effect: "write",
  careful: false,
  input: z.strictObject({
    title: text().describe("The title."),
    team: text().describe(
      "The team's key, exact name or UUID. Always needed: the default team is only for reads.",
    ),
    description,
    project: projectRef.optional(),
    assignee,
    priority,
    state: text()
      .optional()
      .describe(
        "The name or UUID of one of the team's states, from linear_list_states.",
      ),
    labels: labels
      .optional()
      .describe("Its labels, by name or UUID, with commas in between."),
    estimate,
    cycle,
    parent: issueRef
      .optional()
      .describe("The issue that this one is a part of, such as ENG-123."),
    dueDate: date.describe("The due date, as YYYY-MM-DD."),
  }),
  privateInputs: ["description"],
  action: ({ title, team }) => `create issue "${title}" in team "${team}"`,
  run: (issue, { client, newId }) =>
    createIssue(client, {
      ...issue,
      ...(newId !== undefined && { id: newId }),
    }),
});
