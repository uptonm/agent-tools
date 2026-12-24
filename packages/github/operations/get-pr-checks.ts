import { z } from "zod";
import type { GithubClient } from "../client";
import { type ItemRef, nameOf } from "../refs";
import { CHECK_FIELDS, checkSchema, summarizeChecks } from "./checks";

/** 100 checks each. */
const MAX_PAGES = 10;

const GET_PR_CHECKS = `
  query GetPrChecks($owner: String!, $name: String!, $number: Int!, $after: String) {
    repository(owner: $owner, name: $name) {
      pullRequest(number: $number) {
        statusCheckRollup {
          contexts(first: 100, after: $after) {
            nodes { ${CHECK_FIELDS} }
            pageInfo { hasNextPage endCursor }
          }
        }
      }
    }
  }
`;

const checksSchema = z.object({
  repository: z.object({
    pullRequest: z.object({
      // Null when the PR has no checks at all.
      statusCheckRollup: z
        .object({
          contexts: z.object({
            nodes: z.array(checkSchema),
            pageInfo: z.object({
              hasNextPage: z.boolean(),
              endCursor: z.string().nullable(),
            }),
          }),
        })
        .nullable(),
    }),
  }),
});

export async function getPrChecks(
  client: GithubClient,
  { repo, number }: ItemRef,
) {
  const what = `pull request ${nameOf(repo)}#${number}`;
  const checks: z.output<typeof checkSchema>[] = [];
  let after: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const variables: object = { ...repo, number, after };
    const { repository }: z.output<typeof checksSchema> = await client.query(
      GET_PR_CHECKS,
      variables,
      what,
      checksSchema,
    );
    const contexts = repository.pullRequest.statusCheckRollup?.contexts;
    checks.push(...(contexts?.nodes ?? []));
    after = contexts?.pageInfo.hasNextPage ? contexts.pageInfo.endCursor : null;
    if (!after) break;
  }
  return { ...summarizeChecks(checks), truncated: after !== null };
}
