import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { listComments } from "../operations/comments";
import { issueRef, limit, pageToken } from "./inputs";

export const listCommentsTool = defineLinearTool({
  name: "linear_list_comments",
  description:
    "Read the comments of a Linear issue, newest first. replyTo is the comment that one answers.",
  effect: "read",
  input: z.strictObject({ issue: issueRef, limit: limit(50), pageToken }),
  run: (input, { client }) => listComments(client, input),
});
