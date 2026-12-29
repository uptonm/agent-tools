import { pathPart, refuse } from "@agent-tools/internal";
import { z } from "zod";
import type { GithubClient, Variables } from "../../client";
import { type ItemRef, nameOf, pathOf, type Repo } from "../../refs";
import { changedFileSchema } from "../changed-files";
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
        id state headRefOid baseRefName isCrossRepository mergeable mergeCommit { oid }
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
      isCrossRepository: z.boolean(),
      mergeable: z.enum(["MERGEABLE", "CONFLICTING", "UNKNOWN"]),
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
    /** Anybody can open one from a fork of a public repo, and only who may write in the repo itself from a branch there. */
    isFromFork: pull.isCrossRepository,
    /** `UNKNOWN` until GitHub has worked it out, which it starts when it's asked. */
    mergeable: pull.mergeable,
    mergeCommit: pull.mergeCommit?.oid,
    ...{ main: main.name, mainHead: main.target.oid },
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

const attemptSchema = runSchema.extend({ run_attempt: z.int().default(1) });

/** The workflow runs of one commit, and whether all of them are over. With more than were read, nobody knows. */
async function runsOf(
  client: GithubClient,
  repo: Repo,
  commit: string,
  ignoreWorkflow?: string,
) {
  const { workflow_runs: runs, total_count: all } = await client.get({
    path: `${pathOf(repo)}/actions/runs?head_sha=${pathPart(commit)}&per_page=100`,
    what: `repo ${nameOf(repo)}`,
    response: z.object({
      total_count: z.int(),
      workflow_runs: z.array(attemptSchema),
    }),
  });
  const relevant = runs.filter(
    (run) => !ignoreWorkflow || run.name !== ignoreWorkflow,
  );
  const areOver =
    all <= runs.length &&
    relevant.every(({ status }) => status === "completed");
  return { runs: relevant, areOver };
}

/**
 * `passed` only when none failed, none was cancelled, none still runs and at
 * least one passed. Skipped ones count neither way. A workflow run that isn't
 * over still runs: GitHub only lists the check of a job once the jobs that it
 * needs are over, and until then all that's listed has passed. So the runs
 * are read first: a job that fails after that is in the checks. In a repo
 * that has workflows, a commit without any run of them has `none`, whatever
 * else passed on it, such as a preview: `[skip ci]` makes such a commit.
 * `none` says nothing about the repo: right after a push, no commit has any.
 */
export type Checks = "passed" | "failed" | "running" | "none";

/** The checks of one commit, and the commit before it. */
export async function checksOf(
  client: GithubClient,
  repo: Repo,
  commit: string,
  ignoreWorkflow?: string,
): Promise<{ verdict: Checks; parent: string | undefined }> {
  const { runs, areOver } = await runsOf(client, repo, commit, ignoreWorkflow);
  const checks: z.output<typeof checkSchema>[] = [];
  let parent: string | undefined;
  let after: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const variables: Variables = { ...repo, oid: commit, after };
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
  const { pass, fail, cancelled, pending } = summarizeChecks(
    checks.filter(
      (check) => !ignoreWorkflow || check.workflow !== ignoreWorkflow,
    ),
  );
  // With more checks than were read, nobody knows.
  if (pending > 0 || after !== null || !areOver) {
    return { verdict: "running", parent };
  }
  if (fail + cancelled > 0) return { verdict: "failed", parent };
  const isChecked =
    pass > 0 && (runs.length > 0 || !(await hasWorkflows(client, repo)));
  return { verdict: isChecked ? "passed" : "none", parent };
}

/** Whether a repo has checks at all is a fact about the repo, such as this one, and never about one commit. */
export const hasWorkflows = async (client: GithubClient, repo: Repo) =>
  (await listWorkflows(client, repo, 100)).workflows.some(
    ({ state }) => state === "active",
  );

/** GitHub lists no more files of a comparison. */
const MAX_FILES = 300;

const comparedSchema = z.object({
  files: z
    .array(changedFileSchema.pick({ filename: true, previous_filename: true }))
    .optional(),
});

const missingSchema = z.object({
  total_commits: z.int(),
  commits: z.array(z.object({ parents: z.array(z.unknown()) })),
});

/**
 * GitHub lists what a commit changed since the one place where it left the
 * base. After a merge commit on the base that it doesn't have, there can be
 * two such places, and then a file that a merge would change can be missing
 * from the list. With more commits than were read, nobody knows.
 */
async function hasOneStart(
  client: GithubClient,
  repo: Repo,
  base: string,
  commit: string,
) {
  const { total_commits: all, commits } = await client.get({
    path: `${pathOf(repo)}/compare/${pathPart(commit)}...${pathPart(base)}?per_page=100`,
    what: `commit ${commit} in ${nameOf(repo)}`,
    response: missingSchema,
  });
  const areAll = all <= commits.length;
  return areAll && commits.every(({ parents }) => parents.length === 1);
}

/**
 * Every path that a commit changes against a base, a renamed file's old one
 * too: what a merge of that commit into the base puts there. Both are named by
 * their commit, so no push can change what it's the list of. Undefined when it
 * may not be all of them: GitHub lists 300 files and doesn't say that there are
 * more, and some may be missing after a merge commit on the base.
 */
export async function changedPaths(
  client: GithubClient,
  repo: Repo,
  base: string,
  commit: string,
): Promise<string[] | undefined> {
  const { files } = await client.get({
    path: `${pathOf(repo)}/compare/${pathPart(base)}...${pathPart(commit)}?per_page=1`,
    what: `commit ${commit} in ${nameOf(repo)}`,
    response: comparedSchema,
  });
  if (!files || files.length >= MAX_FILES) return undefined;
  if (!(await hasOneStart(client, repo, base, commit))) return undefined;
  return files.flatMap(({ filename, previous_filename: old }) =>
    old === undefined ? [filename] : [filename, old],
  );
}

/**
 * Merges exactly this head into the default branch with a merge commit
 * with this title and no text: the pull request's own are its author's words.
 * Returns the commit that it made there.
 */
export async function mergeCommit(
  client: GithubClient,
  ref: ItemRef,
  commit: string,
  title: string,
): Promise<string> {
  const { apply } = await planMerge(client, ref, "merge", { commit, title });
  return z.object({ sha: z.string() }).parse(await apply()).sha;
}

const PASSED = ["success", "skipped", "neutral"];

/**
 * Starts the failed jobs of a commit's workflow runs again, each one once: a
 * test can fail by its own timing. `again` while that runs, `twice` when all
 * that failed ran twice already, and `none` when nothing that failed can be
 * run again from here.
 */
export async function runFailedAgain(
  client: GithubClient,
  repo: Repo,
  commit: string,
  ignoreWorkflow?: string,
): Promise<"again" | "twice" | "none"> {
  const { runs, areOver } = await runsOf(client, repo, commit, ignoreWorkflow);
  if (!areOver) return "again";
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

/**
 * GitHub's own revert of a merged pull request, by the ID that `readPull`
 * gave, merged at once under this title: nobody wrote a word of it. Nothing is
 * forced. After GitHub's own no, mostly because of a conflict, the default
 * branch is as it was. After an answer that got lost, nobody knows, so whoever
 * calls this notes that it does before it does.
 */
export async function revertPull(
  client: GithubClient,
  { repo, number }: ItemRef,
  id: string,
  title: string,
): Promise<void> {
  const what = `pull request ${nameOf(repo)}#${number}`;
  const { data } = await client.change({
    ...{ method: "POST", path: "/graphql", repo, what },
    body: { query: REVERT, variables: { id } },
    response: revertSchema,
  });
  const made = data?.revertPullRequest?.revertPullRequest;
  if (!made) throw refuse(`GitHub couldn't make a revert of ${what}.`);
  const revert = { repo, number: made.number };
  await mergeCommit(client, revert, made.headRefOid, title);
}

/** Whether the live commit is the merge itself or contains it. */
export async function includesMerge(
  client: GithubClient,
  repo: Repo,
  merge: string,
  live: string,
) {
  if (merge === live) return true;
  const { status } = await client.get({
    path: `${pathOf(repo)}/compare/${pathPart(merge)}...${pathPart(live)}?per_page=1`,
    what: "production commit",
    response: z.object({ status: z.string() }),
  });
  return status === "ahead";
}
