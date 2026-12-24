import { z } from "zod";
import type { GithubClient } from "../client";
import { nameOf, type Repo } from "../refs";
import { AUTHOR, authorSchema } from "./author";

export const PR_STATES = ["open", "closed", "merged", "all"] as const;

export const PR_FIELDS = `
  number title state isDraft ${AUTHOR} headRefName baseRefName url createdAt updatedAt
`;

export const prSchema = z.object({
  number: z.int(),
  title: z.string(),
  state: z.string(),
  isDraft: z.boolean(),
  author: authorSchema,
  headRefName: z.string(),
  baseRefName: z.string(),
  url: z.url(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export function toPr({
  headRefName,
  baseRefName,
  ...pr
}: z.output<typeof prSchema>) {
  return { ...pr, headRef: headRefName, baseRef: baseRefName };
}

// Search finds nothing in a repo it can't see, so ask for the repo as well: that fails loudly.
const LIST_PRS = `
  query ListPrs($owner: String!, $name: String!, $search: String!, $limit: Int!) {
    repository(owner: $owner, name: $name) { id }
    search(query: $search, type: ISSUE, first: $limit) {
      nodes { ... on PullRequest { ${PR_FIELDS} } }
      pageInfo { hasNextPage }
    }
  }
`;

const listSchema = z.object({
  search: z.object({
    nodes: z.array(prSchema),
    pageInfo: z.object({ hasNextPage: z.boolean() }),
  }),
});

interface Filters {
  state: (typeof PR_STATES)[number];
  author?: string;
  limit: number;
}

/** Newest first. "closed" includes merged ones, as it does in gh. */
export async function listPrs(
  client: GithubClient,
  repo: Repo,
  { state, author, limit }: Filters,
) {
  const search = [
    `repo:${nameOf(repo)} is:pr sort:created-desc`,
    state !== "all" && `is:${state}`,
    author && `author:${author}`,
  ];
  const what = `repo ${nameOf(repo)}`;
  const variables = {
    ...repo,
    search: search.filter(Boolean).join(" "),
    limit,
  };
  const found = await client.query(LIST_PRS, variables, what, listSchema);
  return {
    pullRequests: found.search.nodes.map(toPr),
    hasMore: found.search.pageInfo.hasNextPage,
  };
}
