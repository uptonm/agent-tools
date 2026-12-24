import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { commentOnIssue } from "../operations/comments";
import { commentRef, issueRef, text } from "./inputs";

export const commentOnIssueTool = defineLinearTool({
  name: "linear_comment_on_issue",
  description:
    "Add a comment to a Linear issue, or answer one that's there. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({
    issue: issueRef,
    body: text().describe("The comment, in Markdown."),
    replyTo: commentRef
      .optional()
      .describe("The ID of the comment to answer, from linear_list_comments."),
  }),
  privateInputs: ["body"],
  action: ({ issue, replyTo }) =>
    replyTo
      ? `answer a comment on issue ${issue}`
      : `comment on issue ${issue}`,
  run: (comment, { client }) => commentOnIssue(client, comment),
});
