import { z } from "zod";
import type { GithubClient } from "../client";
import { nameOf, type Repo } from "../refs";
import { AUTHOR, authorSchema } from "./author";
import { CHECK_FIELDS, checkSchema, summarizeChecks } from "./checks";
import { listRuns } from "./list-runs";

const MAX_PRS = 20;
const MAX_RUNS = 10;
const MAX_FAILING = 10;

const SUMMARY = `
  query Summary($owner: String!, $name: String!, $mine: String!, $toReview: String!) {
    repository(owner: $owner, name: $name) { id }
    mine: search(query: $mine, type: ISSUE, first: ${MAX_PRS}) {
      nodes {
        ... on PullRequest {
          number title isDraft headRefName url updatedAt
          statusCheckRollup {
            contexts(first: 100) { nodes { ${CHECK_FIELDS} } pageInfo { hasNextPage } }
          }
        }
      }
      pageInfo { hasNextPage }
    }
    toReview: search(query: $toReview, type: ISSUE, first: ${MAX_PRS}) {
      nodes { ... on PullRequest { number title isDraft ${AUTHOR} url updatedAt } }
      pageInfo { hasNextPage }
    }
  }
`;

const pageInfo = z.object({ hasNextPage: z.boolean() });
const prSchema = z.object({
  number: z.int(),
  title: z.string(),
  isDraft: z.boolean(),
  url: z.url(),
  updatedAt: z.string(),
});

const summarySchema = z.object({
  mine: z.object({
    nodes: z.array(
      prSchema.extend({
        headRefName: z.string(),
        statusCheckRollup: z
          .object({
            contexts: z.object({ nodes: z.array(checkSchema), pageInfo }),
          })
          .nullable(),
      }),
    ),
    pageInfo,
  }),
  toReview: z.object({
    nodes: z.array(prSchema.extend({ author: authorSchema })),
    pageInfo,
  }),
});

type MyPr = z.output<typeof summarySchema>["mine"]["nodes"][number];

function toMyPr({ headRefName, statusCheckRollup, ...pr }: MyPr) {
  const contexts = statusCheckRollup?.contexts;
  const checks = summarizeChecks(contexts?.nodes ?? []);
  return {
    ...pr,
    headRef: headRefName,
    checks: {
      ...checks,
      failing: checks.failing.slice(0, MAX_FAILING),
      truncated: contexts?.pageInfo.hasNextPage ?? false,
    },
  };
}

/** Two requests, however many pull requests there are. */
export async function getSummary(
  client: GithubClient,
  repo: Repo,
  username: string,
) {
  const open = `repo:${nameOf(repo)} is:pr is:open sort:created-desc`;
  const variables = {
    ...repo,
    mine: `${open} author:${username}`,
    toReview: `${open} review-requested:${username}`,
  };
  const [{ mine, toReview }, failed] = await Promise.all([
    client.query(SUMMARY, variables, `repo ${nameOf(repo)}`, summarySchema),
    listRuns(client, repo, { status: "failure", limit: MAX_RUNS }),
  ]);
  return {
    repo: nameOf(repo),
    openPrs: mine.nodes.map(toMyPr),
    openPrsTruncated: mine.pageInfo.hasNextPage,
    reviewRequested: toReview.nodes,
    reviewRequestedTruncated: toReview.pageInfo.hasNextPage,
    failedRuns: failed.runs,
  };
}
