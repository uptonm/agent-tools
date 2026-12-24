import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { commentOnIssue } from "../operations/comment-on-issue";
import { issueRef, text } from "./inputs";

export const commentOnIssueTool = defineLinearTool({
  name: "linear_comment_on_issue",
  description: "Add a comment to a Linear issue. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({
    issue: issueRef,
    body: text().describe("The comment, in Markdown."),
  }),
  privateInputs: ["body"],
  action: ({ issue }) => `comment on issue ${issue}`,
  run: ({ issue, body }, { client }) => commentOnIssue(client, issue, body),
});
