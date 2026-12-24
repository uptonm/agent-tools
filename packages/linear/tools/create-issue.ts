import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { createIssue } from "../operations/create-issue";
import { assignee, description, priority, projectRef, text } from "./inputs";

export const createIssueTool = defineLinearTool({
  name: "linear_create_issue",
  description: "Create a Linear issue. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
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
      .describe("The name or UUID of one of the team's states."),
  }),
  privateInputs: ["description"],
  action: ({ title, team }) => `create issue "${title}" in team "${team}"`,
  run: (issue, { client }) => createIssue(client, issue),
});
