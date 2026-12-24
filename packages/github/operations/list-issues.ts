import { z } from "zod";
import type { GithubClient } from "../client";
import { nameOf, type Repo } from "../refs";
import { AUTHOR, authorSchema } from "./author";

export const ISSUE_STATES = ["open", "closed", "all"] as const;

export const ISSUE_FIELDS = `
  number title state ${AUTHOR} createdAt updatedAt url
  labels(first: 100) { nodes { name } }
  assignees(first: 20) { nodes { login } }
`;

export const issueSchema = z.object({
  number: z.int(),
  title: z.string(),
  state: z.string(),
  author: authorSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  url: z.url(),
  labels: z.object({ nodes: z.array(z.object({ name: z.string() })) }),
  assignees: z.object({ nodes: z.array(z.object({ login: z.string() })) }),
});

export function toIssue({
  labels,
  assignees,
  ...issue
}: z.output<typeof issueSchema>) {
  return {
    ...issue,
    labels: labels.nodes.map(({ name }) => name),
    assignees: assignees.nodes.map(({ login }) => login),
  };
}

const LIST_ISSUES = `
  query ListIssues(
    $owner: String!, $name: String!, $states: [IssueState!], $labels: [String!], $limit: Int!
  ) {
    repository(owner: $owner, name: $name) {
      issues(
        first: $limit, states: $states, labels: $labels
        orderBy: { field: CREATED_AT, direction: DESC }
      ) {
        nodes { ${ISSUE_FIELDS} }
        pageInfo { hasNextPage }
      }
    }
  }
`;

const listSchema = z.object({
  repository: z.object({
    issues: z.object({
      nodes: z.array(issueSchema),
      pageInfo: z.object({ hasNextPage: z.boolean() }),
    }),
  }),
});

interface Filters {
  state: (typeof ISSUE_STATES)[number];
  label?: string;
  limit: number;
}

/** Newest first. Pull requests are left out. */
export async function listIssues(
  client: GithubClient,
  repo: Repo,
  { state, label, limit }: Filters,
) {
  const { repository } = await client.query(
    LIST_ISSUES,
    {
      ...repo,
      limit,
      states: state === "all" ? null : [state.toUpperCase()],
      labels: label ? [label] : null,
    },
    `repo ${nameOf(repo)}`,
    listSchema,
  );
  const { nodes, pageInfo } = repository.issues;
  return { issues: nodes.map(toIssue), hasMore: pageInfo.hasNextPage };
}
