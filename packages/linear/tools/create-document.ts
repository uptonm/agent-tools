import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { createDocument } from "../operations/documents";
import { issueRef, projectRef, text } from "./inputs";

export const createDocumentTool = defineLinearTool({
  name: "linear_create_document",
  description:
    "Create a Linear document in a project, an issue or a team. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
  input: z
    .strictObject({
      title: text().describe("The title."),
      content: text().optional().describe("The text, in Markdown."),
      project: projectRef.optional(),
      issue: issueRef.optional(),
      team: text().optional().describe("The team's key, exact name or UUID."),
    })
    .refine(
      ({ project, issue, team }) =>
        [project, issue, team].filter((place) => place !== undefined).length ===
        1,
      "Send one of project, issue or team, which it then belongs to.",
    ),
  privateInputs: ["content"],
  action: ({ title, project, issue, team }) =>
    `create the document "${title}" in ${
      project ? `project "${project}"` : (issue ?? `team "${team}"`)
    }`,
  run: (document, { client }) => createDocument(client, document),
});
