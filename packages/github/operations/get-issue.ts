import { z } from "zod";
import type { GithubClient } from "../client";
import { type ItemRef, nameOf } from "../refs";
import { cut } from "../text";
import { AUTHOR, authorSchema } from "./author";
import { ISSUE_FIELDS, issueSchema, toIssue } from "./list-issues";

const MAX_BODY = 20_000;
const MAX_COMMENT = 4_000;
const MAX_COMMENTS = 20;

const GET_ISSUE = `
  query GetIssue($owner: String!, $name: String!, $number: Int!) {
    repository(owner: $owner, name: $name) {
      issue(number: $number) {
        ${ISSUE_FIELDS}
        body closedAt stateReason milestone { title }
        comments(last: ${MAX_COMMENTS}) { totalCount nodes { ${AUTHOR} createdAt body } }
      }
    }
  }
`;

const detailSchema = z.object({
  repository: z.object({
    issue: issueSchema.extend({
      body: z.string(),
      closedAt: z.string().nullable(),
      stateReason: z.string().nullable(),
      milestone: z.object({ title: z.string() }).nullable(),
      comments: z.object({
        totalCount: z.int(),
        nodes: z.array(
          z.object({
            author: authorSchema,
            createdAt: z.string(),
            body: z.string(),
          }),
        ),
      }),
    }),
  }),
});

function cutBody(body: string, maxLength: number) {
  const { text, isTruncated } = cut(body, maxLength);
  return { body: text, bodyTruncated: isTruncated };
}

export async function getIssue(
  client: GithubClient,
  { repo, number }: ItemRef,
) {
  const { repository } = await client.query(
    GET_ISSUE,
    { ...repo, number },
    `issue ${nameOf(repo)}#${number}`,
    detailSchema,
  );
  const { body, milestone, comments, ...issue } = repository.issue;
  return {
    ...toIssue(issue),
    ...cutBody(body, MAX_BODY),
    milestone: milestone?.title ?? null,
    comments: comments.nodes.map((comment) => ({
      ...comment,
      ...cutBody(comment.body, MAX_COMMENT),
    })),
    totalComments: comments.totalCount,
    commentsTruncated: comments.totalCount > comments.nodes.length,
  };
}
