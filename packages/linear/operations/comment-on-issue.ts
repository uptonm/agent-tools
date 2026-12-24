import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../client";

const CREATE_COMMENT = `
  mutation CreateComment($input: CommentCreateInput!) {
    commentCreate(input: $input) {
      success
      comment { id url issue { identifier } }
    }
  }
`;

const commentSchema = z.object({
  commentCreate: z.object({
    success: z.boolean(),
    comment: z
      .object({
        id: z.string(),
        url: z.url(),
        issue: z.object({ identifier: z.string() }),
      })
      .nullable(),
  }),
});

export async function commentOnIssue(
  client: LinearClient,
  issueId: string,
  body: string,
) {
  const { commentCreate } = await client.mutate(
    CREATE_COMMENT,
    { input: { issueId, body } },
    commentSchema,
  );
  if (!commentCreate.success || !commentCreate.comment) {
    throw new ToolError("upstream", "Linear did not save the comment.");
  }
  const { issue, ...comment } = commentCreate.comment;
  return { comment, issue };
}
