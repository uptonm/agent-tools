import { pathPart, refuse } from "@agent-tools/internal";
import { z } from "zod";
import type { GithubClient } from "../../client";
import { type ItemRef, nameOf, pathOf, type Repo } from "../../refs";
import {
  CHECK_FIELDS,
  type checkSchema,
  rollupSchema,
  summarizeChecks,
} from "../checks";
import { runSchema } from "../list-runs";
import { listWorkflows } from "../list-workflows";
import { planMerge } from "./pull-requests";

// What merging a pull request with no person there needs. Nothing here asks
// anybody, so whoever calls these decides alone, and names each commit itself.

const PULL_TO_MERGE = `
  query PullToMerge($owner: String!, $name: String!, $number: Int!) {
    repository(owner: $owner, name: $name) {
      defaultBranchRef { name target { oid } }
      pullRequest(number: $number) {
        id state headRefOid baseRefName mergeCommit { oid }
      }
    }
  }
`;

const oid = z.object({ oid: z.string() });
const pullSchema = z.object({
  repository: z.object({
    defaultBranchRef: z.object({ name: z.string(), target: oid }),
    pullRequest: z.object({
      id: z.string(),
      state: z.enum(["OPEN", "MERGED", "CLOSED"]),
      headRefOid: z.string(),
      baseRefName: z.string(),
      mergeCommit: oid.nullable(),
    }),
  }),
});

/** A pull request as it is now, with the head of the default branch. */
export async function readPull(
  client: GithubClient,
  { repo, number }: ItemRef,
) {
  const what = `pull request ${nameOf(repo)}#${number}`;
  const { repository } = await client.query(
    PULL_TO_MERGE,
    { ...repo, number },
    what,
    pullSchema,
  );
  const { defaultBranchRef: main, pullRequest: pull } = repository;
  return {
    ...{ id: pull.id, state: pull.state, head: pull.headRefOid },
    isIntoMain: pull.baseRefName === main.name,
    mergeCommit: pull.mergeCommit?.oid,
    mainHead: main.target.oid,
  };
}

/** 100 checks each. */
const MAX_PAGES = 10;

const COMMIT_CHECKS = `
  query CommitChecks($owner: String!, $name: String!, $oid: GitObjectID!, $after: String) {
    repository(owner: $owner, name: $name) {
      object(oid: $oid) {
        ... on Commit {
          parents(first: 1) { nodes { oid } }
          statusCheckRollup {
            contexts(first: 100, after: $after) {
              nodes { ${CHECK_FIELDS} }
              pageInfo { hasNextPage endCursor }
            }
          }
        }
      }
    }
  }
`;

const commitSchema = z.object({
  repository: z.object({
    object: z.object({
      parents: z.object({ nodes: z.array(oid) }),
      statusCheckRollup: rollupSchema,
    }),
  }),
});

/**
 * `passed` only when none failed, none was cancelled, none still runs and at
 * least one passed. Skipped ones count neither way. `none` says nothing about
 * the repo: right after a push, no commit has any.
 */
export type Checks = "passed" | "failed" | "running" | "none";

/** The checks of one commit, and the commit before it. */
export async function checksOf(
  client: GithubClient,
  repo: Repo,
  commit: string,
): Promise<{ verdict: Checks; parent: string | undefined }> {
  const checks: z.output<typeof checkSchema>[] = [];
  let parent: string | undefined;
  let after: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const variables: object = { ...repo, oid: commit, after };
    const { repository }: z.output<typeof commitSchema> = await client.query(
      COMMIT_CHECKS,
      variables,
      `commit ${commit} in ${nameOf(repo)}`,
      commitSchema,
    );
    const contexts = repository.object.statusCheckRollup?.contexts;
    parent = repository.object.parents.nodes[0]?.oid;
    checks.push(...(contexts?.nodes ?? []));
    after = contexts?.pageInfo.hasNextPage ? contexts.pageInfo.endCursor : null;
    if (!after) break;
  }
  const { pass, fail, cancelled, pending } = summarizeChecks(checks);
  // With more checks than were read, nobody knows.
  const runs = pending > 0 || after !== null;
  const failed = fail + cancelled > 0;
  const verdict = runs
    ? "running"
    : failed
      ? "failed"
      : pass > 0
        ? "passed"
        : "none";
  return { verdict, parent };
}

/** Whether a repo has checks at all is a fact about the repo, such as this one, and never about one commit. */
export const hasWorkflows = async (client: GithubClient, repo: Repo) =>
  (await listWorkflows(client, repo, 100)).workflows.some(
    ({ state }) => state === "active",
  );

/** Merges exactly this commit, and only into the default branch. Returns the commit that it made there. */
export async function mergeCommit(
  client: GithubClient,
  ref: ItemRef,
  commit: string,
): Promise<string> {
  const { apply } = await planMerge(client, ref, "squash", commit);
  return z.object({ sha: z.string() }).parse(await apply()).sha;
}

const attemptSchema = runSchema.extend({ run_attempt: z.int().default(1) });
const PASSED = ["success", "skipped", "neutral"];

/**
 * Starts the failed jobs of a commit's workflow runs again, each one once.
 * `again` while that runs, `twice` when all that failed ran twice already, and
 * `none` when nothing that failed can be run again from here.
 */
async function runFailedAgain(
  client: GithubClient,
  repo: Repo,
  commit: string,
): Promise<"again" | "twice" | "none"> {
  const { workflow_runs: runs } = await client.get({
    path: `${pathOf(repo)}/actions/runs?head_sha=${pathPart(commit)}&per_page=100`,
    what: `repo ${nameOf(repo)}`,
    response: z.object({ workflow_runs: z.array(attemptSchema) }),
  });
  if (runs.some(({ status }) => status !== "completed")) return "again";
  const failed = runs.filter(
    ({ conclusion }) => !PASSED.includes(conclusion ?? ""),
  );
  const first = failed.filter(({ run_attempt }) => run_attempt === 1);
  for (const { id } of first) {
    await client.change({
      method: "POST",
      path: `${pathOf(repo)}/actions/runs/${id}/rerun-failed-jobs`,
      what: `workflow run ${id} in ${nameOf(repo)}`,
    });
  }
  return first.length > 0 ? "again" : failed.length > 0 ? "twice" : "none";
}

const REVERT = `
  mutation RevertPull($id: ID!) {
    revertPullRequest(input: { pullRequestId: $id }) {
      revertPullRequest { number headRefOid }
    }
  }
`;

const revertSchema = z.object({
  data: z
    .object({
      revertPullRequest: z
        .object({
          revertPullRequest: z
            .object({ number: z.int(), headRefOid: z.string() })
            .nullable(),
        })
        .nullable(),
    })
    .nullish(),
});

/** GitHub's own revert of a merged pull request, merged at once: nobody wrote a word of it. */
async function revertPull(
  client: GithubClient,
  { repo, number }: ItemRef,
  id: string,
): Promise<void> {
  const what = `pull request ${nameOf(repo)}#${number}`;
  const { data } = await client.change({
    ...{ method: "POST", path: "/graphql", what },
    body: { query: REVERT, variables: { id } },
    response: revertSchema,
  });
  const made = data?.revertPullRequest?.revertPullRequest;
  if (!made) throw refuse(`GitHub couldn't make a revert of ${what}.`);
  await mergeCommit(client, { repo, number: made.number }, made.headRefOid);
}

/** What became of a merge whose checks failed on the default branch. Only the first one took it back. */
export type TakenBack =
  ("taken back" | "merged after") | ("not run again" | "no revert");

/**
 * Takes a pull request's merge back, when its checks failed on the default
 * branch. First they run again, once: a test can fail by its own timing.
 * Undefined while they do. After the second time it's reverted, and only
 * while its commit is still the head: nothing else was merged after it. When
 * GitHub can't make the revert, mostly because of a conflict, nothing is
 * forced and nothing is tried again.
 */
export async function takeBack(
  client: GithubClient,
  ref: ItemRef,
  merged: string,
): Promise<TakenBack | undefined> {
  const again = await runFailedAgain(client, ref.repo, merged);
  if (again !== "twice") return again === "again" ? undefined : "not run again";
  const { id, mainHead } = await readPull(client, ref);
  if (mainHead !== merged) return "merged after";
  return revertPull(client, ref, id).then(
    () => "taken back" as const,
    () => "no revert" as const,
  );
}
