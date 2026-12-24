import { z } from "zod";
import type { GithubClient } from "../client";
import { nameOf, type Repo } from "../refs";

const COMMIT = "oid ... on Commit { committedDate messageHeadline }";

/** `query` is a part of the name. */
const LIST_REFS = `
  query ListRefs(
    $owner: String!, $name: String!, $prefix: String!, $part: String
    $limit: Int!, $order: RefOrder!
  ) {
    repository(owner: $owner, name: $name) {
      defaultBranchRef { name }
      refs(refPrefix: $prefix, first: $limit, query: $part, orderBy: $order) {
        nodes { name target { ${COMMIT} ... on Tag { target { ${COMMIT} } } } }
        pageInfo { hasNextPage }
      }
    }
  }
`;

const commitSchema = z.object({
  oid: z.string(),
  committedDate: z.string().nullish(),
  messageHeadline: z.string().nullish(),
});

const listSchema = z.object({
  repository: z.object({
    defaultBranchRef: z.object({ name: z.string() }).nullable(),
    refs: z
      .object({
        nodes: z.array(
          z.object({
            name: z.string(),
            // A tag with a text of its own points at the commit in turn.
            target: commitSchema
              .extend({ target: commitSchema.optional() })
              .nullable(),
          }),
        ),
        pageInfo: z.object({ hasNextPage: z.boolean() }),
      })
      .nullable(),
  }),
});

interface Filters {
  /** A part of the name. */
  name?: string | undefined;
  limit: number;
}

async function listRefs(
  client: GithubClient,
  repo: Repo,
  { name, limit }: Filters,
  prefix: string,
  order: { field: string; direction: string },
) {
  const { repository } = await client.query(
    LIST_REFS,
    { ...repo, prefix, part: name ?? null, limit, order },
    `repo ${nameOf(repo)}`,
    listSchema,
  );
  const { refs, defaultBranchRef } = repository;
  return {
    defaultBranch: defaultBranchRef?.name ?? null,
    refs: (refs?.nodes ?? []).map(({ name, target }) => {
      const commit = target?.target ?? target;
      return {
        name,
        sha: commit?.oid ?? null,
        message: commit?.messageHeadline ?? null,
        committedAt: commit?.committedDate ?? null,
      };
    }),
    hasMore: refs?.pageInfo.hasNextPage ?? false,
  };
}

/** By name, because GitHub can't sort branches by date. */
export async function listBranches(
  client: GithubClient,
  repo: Repo,
  filters: Filters,
) {
  const { refs, ...rest } = await listRefs(
    client,
    repo,
    filters,
    "refs/heads/",
    { field: "ALPHABETICAL", direction: "ASC" },
  );
  return { branches: refs, ...rest };
}

export async function listTags(
  client: GithubClient,
  repo: Repo,
  filters: Filters,
) {
  const { refs, hasMore } = await listRefs(
    client,
    repo,
    filters,
    "refs/tags/",
    { field: "TAG_COMMIT_DATE", direction: "DESC" },
  );
  return { tags: refs, hasMore };
}
