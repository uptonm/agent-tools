import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../linear-tool";
import { planCommentUpdate } from "../operations/comments";
import { commentRef, text } from "./inputs";

export const updateCommentTool = definePreviewedTool({
  name: "linear_update_comment",
  description:
    "Replace the text of a Linear comment that you wrote. Without confirm: true, it shows the text now and after.",
  effect: "destructive",
  // Linear keeps the earlier versions of a document, but not of a comment.
  careful: "Can't be undone",
  input: z.strictObject({
    comment: commentRef,
    body: text().describe("The whole new text, in Markdown."),
  }),
  privateInputs: ["body"],
  action: ({ comment }) => `replace the text of comment ${comment}`,
  ...planned(planCommentUpdate),
});
