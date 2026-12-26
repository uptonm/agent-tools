/** What the fake GitHub holds: one private repo that the App is installed on. */
export const REPO = "octo/widgets";
/** Exists, but the App isn't installed on it. Must look the same as a repo that doesn't exist. */
export const HIDDEN_REPO = "octo/secret";
/** Somebody else's, which everybody can read. The App isn't installed there. */
export const PUBLIC_REPO = "mona/open";
/** One of the owner's that everybody can read. */
export const OWN_PUBLIC_REPO = "octo/repo-0";
/** One of the owner's that nobody pushed anything to yet. */
export const EMPTY_REPO = "octo/repo-33";

export const OWNER = { id: 1, login: "octo" };

/** All that the App can see: more than one page of them. */
export const installedRepos = [
  REPO,
  ...Array.from({ length: 34 }, (_, index) => `octo/repo-${index}`),
].map((full_name, index) => ({
  id: 100 + index,
  name: full_name.split("/")[1],
  owner: OWNER,
  full_name,
  description: index === 1 ? "The first one" : null,
  default_branch: "main",
  visibility: index === 1 ? "public" : "private",
  archived: false,
  fork: false,
  html_url: `https://github.com/${full_name}`,
  pushed_at: index === 34 ? null : `2026-01-01T00:${10 + index}:00Z`,
}));

export const time = (minute: number) =>
  `2026-01-01T00:${String(minute).padStart(2, "0")}:00Z`;
export const user = (login: string) => ({ __typename: "User", login });
const page = <T>(nodes: T[], hasNextPage = false) => ({
  nodes,
  pageInfo: { hasNextPage, endCursor: hasNextPage ? "next" : null },
});

const run = (name: string, conclusion: string | null, minute: number) => ({
  __typename: "CheckRun",
  name,
  status: conclusion ? "COMPLETED" : "IN_PROGRESS",
  conclusion,
  startedAt: time(minute),
  detailsUrl: `https://github.com/${REPO}/runs/${minute}`,
  checkSuite: {
    workflowRun: { event: "pull_request", workflow: { name: "CI" } },
  },
});

/** Two pages, so a reader that stops after one misses the failing status. */
export const checkPages = [
  page(
    [
      run("test", "FAILURE", 1),
      run("test", "SUCCESS", 2),
      run("lint", "FAILURE", 3),
      run("docs", "SKIPPED", 4),
      run("build", null, 5),
      run("e2e", "CANCELLED", 6),
    ],
    true,
  ),
  page([
    {
      __typename: "StatusContext",
      context: "deploy",
      state: "ERROR",
      targetUrl: null,
      createdAt: time(7),
    },
  ]),
];

const pr = (number: number, author: object | null, fields = {}) => ({
  number,
  title: `Pull request ${number}`,
  state: "OPEN",
  isDraft: false,
  author,
  headRefName: `branch-${number}`,
  baseRefName: "main",
  isCrossRepository: false,
  url: `https://github.com/${REPO}/pull/${number}`,
  createdAt: time(number),
  updatedAt: time(number),
  body: "",
  mergeable: "MERGEABLE",
  mergeStateStatus: "CLEAN",
  reviewDecision: null,
  additions: 1,
  deletions: 0,
  changedFiles: 1,
  mergedAt: null,
  closedAt: null,
  latestReviews: { nodes: [] },
  labels: { nodes: [] },
  reviewRequests: [] as string[],
  statusCheckRollup: null as { contexts: unknown } | null,
  id: `PR_${number}`,
  headRefOid: String(number).repeat(40),
  mergeCommit: null as { oid: string } | null,
  ...fields,
});

/**
 * For what merges by itself, and tests change all of it. The head of the main
 * branch, what it says to a merge, and each commit's parent and checks: a check is how it ended, such
 * as SUCCESS, or IN_PROGRESS. A commit that isn't here has neither.
 */
export const main = {
  head: "a".repeat(40),
  /** What GitHub says to a merge instead of making it, with a 405. */
  refuses: undefined as string | undefined,
  /** For each commit that the main branch has and a pull request's doesn't: how many parents it has. */
  since: [1],
};
export const commits: Record<
  string,
  {
    parent?: string;
    checks?: string[];
    /** Its checks came from something else than a workflow, such as a preview. */
    hasNoRun?: boolean;
  }
> = {};
/** The files that a commit changes against any base, by the commit, as a comparison lists them. */
export const changed: Record<
  string,
  { filename: string; previous_filename?: string }[]
> = {};
/** The pull request that a revert makes, or undefined when GitHub can't make one. */
export const revert = { makes: 7 as number | undefined, made: 0 };

const link = (number: number) => `https://github.com/${REPO}/pull/${number}`;

export const prs = [
  pr(
    4,
    { __typename: "Bot", login: "dependabot" },
    { reviewRequests: ["mona"] },
  ),
  pr(3, user("mona"), {
    body: `Stack: ${link(2)} ${link(3)} ${link(2)}\n${"x".repeat(20_000)}`,
    reviewDecision: "CHANGES_REQUESTED",
    latestReviews: {
      nodes: [
        {
          author: user("hubot"),
          state: "CHANGES_REQUESTED",
          submittedAt: time(9),
        },
      ],
    },
    labels: { nodes: [{ name: "bug" }] },
    statusCheckRollup: { contexts: checkPages[0] },
  }),
  pr(2, user("hubot"), { state: "MERGED", mergedAt: time(8) }),
  pr(1, null, { state: "CLOSED", closedAt: time(8) }),
];

export const PATCH = "diff --git a/a.ts b/a.ts\n+added\n";
/** For PR 4. The cap falls in the middle of a two-byte character. */
export const LONG_PATCH = `+${"é".repeat(200_000)}`;
export const files = Array.from({ length: 101 }, (_, index) => ({
  filename: `file-${index}.ts`,
  ...{ status: "modified", additions: 2, deletions: 1 },
  patch: `@@ -1 +1,2 @@ ${index}`,
  ...(index === 1 && { status: "renamed", previous_filename: "old.ts" }),
  // A picture, for one.
  ...(index === 2 && { patch: undefined }),
}));

const issue = (number: number, state: string, labels: string[]) => ({
  number,
  title: `Issue ${number}`,
  state,
  author: user("mona"),
  createdAt: time(number),
  updatedAt: time(number),
  url: `https://github.com/${REPO}/issues/${number}`,
  labels: { nodes: labels.map((name) => ({ name })) },
  assignees: { nodes: [{ login: "hubot" }] },
  body: "It broke.",
  closedAt: state === "CLOSED" ? time(9) : null,
  stateReason: state === "CLOSED" ? "COMPLETED" : null,
  milestone: { title: "v2" },
  comments: Array.from({ length: number === 11 ? 25 : 0 }, (_, index) => ({
    author: user("hubot"),
    createdAt: time(index),
    url: `https://github.com/${REPO}/issues/${number}#issuecomment-${index}`,
    body: index === 24 ? "y".repeat(5_000) : `Comment ${index}`,
  })),
});

export const issues = [
  issue(12, "OPEN", []),
  issue(11, "OPEN", ["bug"]),
  issue(10, "CLOSED", ["bug"]),
];

export const runs = [
  { id: 900, branch: "main", status: "completed", conclusion: "failure" },
  { id: 901, branch: "main", status: "completed", conclusion: "success" },
  { id: 902, branch: "dev", status: "in_progress", conclusion: null },
].map(({ id, branch, ...state }) => ({
  id,
  run_number: id - 890,
  name: "CI",
  display_title: `Run ${id}`,
  head_branch: branch,
  event: "push",
  ...state,
  created_at: time(1),
  updated_at: time(3),
  html_url: `https://github.com/${REPO}/actions/runs/${id}`,
  run_attempt: 2,
  run_started_at: time(1),
  head_sha: "abc123",
}));

const job = (id: number, name: string, conclusion: string) => ({
  id,
  name,
  status: "completed",
  conclusion,
  started_at: time(1),
  completed_at: time(2),
  html_url: `https://github.com/${REPO}/actions/runs/900/job/${id}`,
  steps: [
    { name: "Set up job", conclusion: "success" },
    { name: `Run ${name}`, conclusion },
    { name: "Clean up", conclusion: null },
  ],
});

/** By run. The second one is over, the third still goes on. */
export const jobs: Record<string, ReturnType<typeof job>[]> = {
  900: [job(1, "test", "failure")],
  901: [
    job(2, "build", "success"),
    job(3, "moved", "success"),
    job(4, "expired", "success"),
  ],
  902: [5, 6, 7, 8].map((id) => job(id, `test ${id}`, "timed_out")),
};

export const releases = ["v2.0.0-rc.1", "v1.0.0"].map((tag) => ({
  tag_name: tag,
  name: null,
  published_at: time(1),
  prerelease: tag.includes("rc"),
  draft: false,
  html_url: `https://github.com/${REPO}/releases/tag/${tag}`,
}));

/** Only for who may write. GitHub gives it an address without its tag. */
export const draftRelease = {
  tag_name: "v2.1.0",
  name: "Not yet",
  published_at: null,
  prerelease: false,
  draft: true,
  html_url: `https://github.com/${REPO}/releases/tag/untagged-1a2b3c`,
};

export const repo = {
  id: 100,
  name: "widgets",
  owner: OWNER,
  full_name: REPO,
  description: null,
  default_branch: "main",
  visibility: "private",
  archived: false,
  fork: false,
  html_url: `https://github.com/${REPO}`,
  pushed_at: time(1),
};

export const publicRepo = {
  ...repo,
  ...{ id: 700, name: "open", full_name: PUBLIC_REPO, visibility: "public" },
  owner: { id: 2, login: "mona" },
  html_url: `https://github.com/${PUBLIC_REPO}`,
};
