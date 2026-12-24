import { z } from "zod";
import type { GithubClient } from "../client";
import { type ItemRef, nameOf } from "../refs";
import { cut } from "../text";
import { AUTHOR, authorSchema } from "./author";
import { PR_FIELDS, prSchema, toPr } from "./list-prs";

const MAX_BODY = 20_000;

const GET_PR = `
  query GetPr($owner: String!, $name: String!, $number: Int!) {
    repository(owner: $owner, name: $name) {
      pullRequest(number: $number) {
        ${PR_FIELDS}
        body mergeable mergeStateStatus reviewDecision
        additions deletions changedFiles mergedAt closedAt
        latestReviews(first: 100) { nodes { ${AUTHOR} state submittedAt } }
        labels(first: 100) { nodes { name } }
      }
    }
  }
`;

const detailSchema = z.object({
  repository: z.object({
    pullRequest: prSchema.extend({
      body: z.string(),
      mergeable: z.string(),
      mergeStateStatus: z.string(),
      reviewDecision: z.string().nullable(),
      additions: z.int(),
      deletions: z.int(),
      changedFiles: z.int(),
      mergedAt: z.string().nullable(),
      closedAt: z.string().nullable(),
      latestReviews: z.object({
        nodes: z.array(
          z.object({
            author: authorSchema,
            state: z.string(),
            submittedAt: z.string().nullable(),
          }),
        ),
      }),
      labels: z.object({ nodes: z.array(z.object({ name: z.string() })) }),
    }),
  }),
});

/** Stacking tools list a PR's siblings in its body, as links. */
function stackLinks(body: string, ownUrl: string): string[] {
  const links = body.match(/https:\/\/[^\s()<>[\]"']+\/pull\/\d+/g) ?? [];
  return [...new Set(links)].filter((link) => link !== ownUrl);
}

export async function getPr(client: GithubClient, { repo, number }: ItemRef) {
  const { repository } = await client.query(
    GET_PR,
    { ...repo, number },
    `pull request ${nameOf(repo)}#${number}`,
    detailSchema,
  );
  const { body, latestReviews, labels, ...pr } = repository.pullRequest;
  const { text, isTruncated } = cut(body, MAX_BODY);
  return {
    ...toPr(pr),
    body: text,
    bodyTruncated: isTruncated,
    reviews: latestReviews.nodes,
    labels: labels.nodes.map((label) => label.name),
    stackLinks: stackLinks(body, pr.url),
  };
}
