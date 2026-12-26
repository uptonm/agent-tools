import { afterAll, beforeAll, expect, test } from "bun:test";
import { github } from "@agent-tools/github";
import { rerouteGithub } from "./fake-github";
import { PICTURE, SETUP } from "./fake-github-changes";
import { EMPTY_REPO, REPO } from "./fake-github-data";
import { BIG } from "./fake-github-looks";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";
import { ALL_ON } from "./switch-repos-on";

/** Finding the way around GitHub without knowing a name or an ID, against a stand-in. */

const fake = startFakeGithub();
let undo: () => void;
beforeAll(() => {
  undo = rerouteGithub(fake.url);
});
afterAll(async () => {
  undo();
  await fake.stop();
});

const { app, pem } = fake.register({ permissions: PERMISSIONS });
app.isInstalled = true;
const saved = {
  ...{ appId: String(app.id), privateKey: pem },
  ...{ installationId: String(app.id * 10), defaultRepo: REPO },
  reposOn: ALL_ON,
};

async function call(name: string, input: object = {}) {
  const tool = github.tools.find((each) => each.name === `github_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  const keys = { read: async () => ({ ...saved }) };
  const answer = await tool.run(input, { userId: "user_owner", keys });
  // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it needs.
  return (answer as any).content;
}

const errorOf = (name: string, input: object) =>
  call(name, input).then(
    () => undefined,
    (error) => `${error?.code}: ${error?.message}`,
  );

const namesIn = (rows: { name: string }[]) => rows.map(({ name }) => name);
const SHA = (letter: string) => letter.repeat(40);

test("list_repos shows what the App can see, last pushed first", async () => {
  const { repos, hasMore } = await call("list_repos");
  expect(repos).toHaveLength(35);
  expect(hasMore).toBe(false);
  expect(namesIn(repos).slice(0, 2)).toEqual(["repo-32", "repo-31"]);
  // Nobody ever pushed to it.
  expect(repos.at(-1)).toMatchObject({ name: "repo-33", pushedAt: null });

  const found = await call("list_repos", { name: "OCTO/repo-1", limit: 3 });
  expect(namesIn(found.repos)).toEqual(["repo-19", "repo-18", "repo-17"]);
  expect(found.hasMore).toBe(true);
  const [first] = (await call("list_repos", { name: "repo-0" })).repos;
  expect(first).toEqual({
    name: "repo-0",
    nameWithOwner: "octo/repo-0",
    description: "The first one",
    defaultBranch: "main",
    visibility: "public",
    isPrivate: false,
    isArchived: false,
    isFork: false,
    url: "https://github.com/octo/repo-0",
    pushedAt: "2026-01-01T00:11:00Z",
  });
});

test("list_branches and list_tags", async () => {
  const all = await call("list_branches");
  expect(namesIn(all.branches)).toEqual([
    "feature/x",
    "main",
    "old",
    "release",
  ]);
  expect(all).toMatchObject({ defaultBranch: "main", hasMore: false });
  expect(all.branches[1]).toEqual({
    name: "main",
    sha: SHA("a"),
    message: "Fix the header",
    committedAt: "2026-01-01T00:00:00Z",
  });
  const some = await call("list_branches", { name: "e", limit: 1 });
  expect(namesIn(some.branches)).toEqual(["feature/x"]);
  expect(some.hasMore).toBe(true);

  // The first one has a text of its own, so GitHub names the commit one step further.
  const { tags } = await call("list_tags");
  expect(tags).toMatchObject([
    { name: "v1.1.0", sha: SHA("f"), message: "Version 1.1" },
    { name: "v1.0.0", sha: SHA("e") },
  ]);
});

test("list_commits filters by branch, path, author and date", async () => {
  const list = async (input: object) =>
    (await call("list_commits", input)).commits.map(
      ({ message }: { message: string }) => message,
    );
  const all = ["Change 0", "Change 1", "Change 2", "Change 3", "Change 4"];
  expect(await list({ ref: "feature/x" })).toEqual(all);
  expect(await list({ path: "docs/setup.md" })).toEqual(["Change 0"]);
  expect(await list({ author: "app/helper" })).toEqual(["Change 2"]);
  expect(await list({ since: "2026-01-01T00:07:00Z" })).toEqual(
    all.slice(0, 2),
  );

  const { commits, hasMore } = await call("list_commits", { limit: 3 });
  expect(hasMore).toBe(true);
  expect(commits).toHaveLength(3);
  expect(commits[2]).toMatchObject({
    author: "app/helper",
    committedAt: "2026-01-01T00:07:00Z",
  });
  expect(await errorOf("list_commits", { ref: "nope" })).toBe(
    `not_found: GitHub has no commits on nope in ${REPO}, or the App can't see it.`,
  );
});

test("get_commit shows its changes, as far as there's room", async () => {
  const commit = await call("get_commit", { commit: "main" });
  expect(commit).toMatchObject({
    sha: SHA("a"),
    author: "Ada",
    message: "Fix the header\n\nIt was off.",
    messageTruncated: false,
    ...{ parents: [SHA("0")], additions: 5, deletions: 0 },
    hasMoreFiles: false,
  });
  const patches = commit.files.map(
    ({ path, patch }: { path: string; patch: string | null }) =>
      `${path} ${patch?.length ?? null}`,
  );
  // The second long one doesn't fit, and a picture has none.
  expect(patches).toEqual([
    ...["a.ts 2", "long.ts 90000", "longer.ts null"],
    ...["logo.png null", "z.ts 2"],
  ]);
});

test("list_files shows a folder, or everything below it", async () => {
  const list = async (input: object) =>
    (await call("list_files", input)).files.map(
      ({ path, type }: { path: string; type: string }) => `${type} ${path}`,
    );
  expect(await list({})).toEqual([
    ...["folder docs", "folder docs-old", "file big.txt", "file logo.png"],
  ]);
  expect(await call("list_files", { path: "docs", ref: "v1.0.0" })).toEqual({
    commit: SHA("e"),
    files: [
      { path: "docs/old", type: "folder", size: null },
      { path: "docs/setup.md", type: "file", size: SETUP.length },
    ],
    hasMore: false,
  });
  expect(await list({ path: "docs", recursive: true })).toEqual([
    ...["folder docs/old", "file docs/old/b.md", "file docs/setup.md"],
  ]);
  expect(await list({ recursive: true })).toContain("submodule vendor");
  expect(await call("list_files", { recursive: true, limit: 2 })).toMatchObject(
    { hasMore: true },
  );

  expect(await errorOf("list_files", { path: "docs/setup.md" })).toBe(
    "invalid_input: docs/setup.md is a file. github_get_file shows it.",
  );
  expect(await errorOf("list_files", { path: "nope", recursive: true })).toBe(
    `not_found: GitHub has no folder nope in ${REPO}, or the App can't see it.`,
  );
});

test("get_file reads a file at once or in parts", async () => {
  expect(await call("get_file", { path: "docs/setup.md" })).toEqual({
    path: "docs/setup.md",
    commit: SHA("a"),
    size: SETUP.length,
    ...{ totalLines: 4, fromLine: 1, nextLine: null },
    text: SETUP.trimEnd(),
  });
  const part = { path: "docs/setup.md", fromLine: 3, lines: 1 };
  expect(await call("get_file", part)).toMatchObject({
    ...{ fromLine: 3, nextLine: 4, text: "1. Clone it." },
  });
  const behind = { path: "docs/setup.md", fromLine: 9 };
  expect(await call("get_file", behind)).toMatchObject({
    ...{ text: "", nextLine: null, totalLines: 4 },
  });
  expect(await call("get_file", { path: "empty.txt" })).toMatchObject({
    ...{ text: "", totalLines: 0, nextLine: null },
  });

  // Over 1 MB, GitHub only sends it by itself.
  const big = await call("get_file", { path: "big.txt", lines: 5000 });
  expect(big).toMatchObject({ size: Buffer.byteLength(BIG), nextLine: 5001 });
  expect(big.text).toStartWith("é line\né line\n");
});

test("get_file says why it can't show something", async () => {
  const refusals = {
    docs: "invalid_input: docs is a folder. github_list_files shows what's in it.",
    "logo.png": `invalid_input: logo.png isn't text. It has ${PICTURE.length} bytes.`,
    latest: "invalid_input: latest is a symlink, not a file.",
    nope: `not_found: GitHub has no file nope in ${REPO}, or the App can't see it.`,
  };
  for (const [path, refusal] of Object.entries(refusals)) {
    expect(await errorOf("get_file", { path })).toBe(refusal);
  }
  expect(await errorOf("get_file", { path: "../../user" })).toStartWith(
    "invalid_input:",
  );
  // A wrong name of a branch isn't taken for a missing file.
  const elsewhere = { path: "docs/setup.md", ref: "nope" };
  expect(await errorOf("get_file", elsewhere)).toBe(
    `not_found: GitHub has no branch, tag or commit nope in ${REPO}, or the App can't see it.`,
  );
  for (const name of ["list_files", "list_commits"]) {
    expect(await errorOf(name, { repo: EMPTY_REPO })).toEndWith(
      `in ${EMPTY_REPO}, because the repo is empty.`,
    );
  }
});

test("list_comments goes back page by page", async () => {
  const newest = await call("list_comments", { item: "#11", limit: 10 });
  expect(newest).toMatchObject({ total: 25, hasMore: true });
  expect(newest.comments[0].body).toBe("Comment 15");
  // Cut much later than in get_issue.
  expect(newest.comments[9].body).toHaveLength(5_000);

  const { before } = newest;
  const older = await call("list_comments", { item: "11", limit: 20, before });
  expect(older).toMatchObject({ total: 25, hasMore: false, before: null });
  expect(older.comments).toHaveLength(15);
  expect(older.comments[0]).toEqual({
    author: "hubot",
    ...{ body: "Comment 0", bodyTruncated: false },
    createdAt: "2026-01-01T00:00:00Z",
    url: `https://github.com/${REPO}/issues/11#issuecomment-0`,
  });

  const pr = `https://github.com/${REPO}/pull/3`;
  const { comments } = await call("list_comments", { item: pr });
  expect(comments).toMatchObject([{ author: "hubot" }, { author: "mona" }]);
  expect(await errorOf("list_comments", { item: "99" })).toBe(
    `not_found: GitHub has no issue or pull request ${REPO}#99, or the App can't see it.`,
  );
});

test("list_pr_reviews and list_pr_threads show what reviewers wrote", async () => {
  const { reviews } = await call("list_pr_reviews", { pr: "3", limit: 2 });
  expect(reviews).toMatchObject([
    { state: "CHANGES_REQUESTED", body: "Please rename it.", author: "hubot" },
    { state: "APPROVED", body: "" },
  ]);

  const list = (input: object) =>
    call("list_pr_threads", { pr: "3", ...input });
  const all = await list({});
  expect(all).toMatchObject({
    threads: [
      { path: "a.ts", line: 3, isResolved: true, isOutdated: false },
      // Its lines have changed since, so this is where they were.
      { line: 7, isResolved: false, isOutdated: true },
      { line: 12, commentsTruncated: true },
    ],
    hasMore: false,
  });
  expect(all.threads[1].comments).toHaveLength(2);
  const open = await list({ unresolvedOnly: true, limit: 1 });
  expect(open).toMatchObject({ threads: [{ line: 7 }], hasMore: true });
});

test("list_pr_files, and the changes of one of them", async () => {
  const { files, hasMore } = await call("list_pr_files", { pr: "3" });
  expect(files).toHaveLength(100);
  expect(hasMore).toBe(true);
  expect(files[1]).toEqual({
    ...{ path: "file-1.ts", previousPath: "old.ts", status: "renamed" },
    ...{ additions: 2, deletions: 1 },
  });

  const diff = (path: string) => ({ pr: "3", path });
  // It's on the second page.
  expect(await call("get_pr_diff", diff("file-100.ts"))).toEqual({
    patch: "@@ -1 +1,2 @@ 100",
    truncated: false,
  });
  expect(await errorOf("get_pr_diff", diff("nope.ts"))).toStartWith(
    `not_found: ${REPO}#3 doesn't change nope.ts.`,
  );
  expect(await errorOf("get_pr_diff", diff("file-2.ts"))).toStartWith(
    "upstream: GitHub shows no patch for file-2.ts:",
  );
});

test("list_labels and list_workflows", async () => {
  expect(await call("list_labels", { limit: 2 })).toEqual({
    labels: [
      { name: "bug", description: "Something is broken" },
      { name: "help wanted", description: null },
    ],
    hasMore: true,
  });
  expect(await call("list_workflows")).toMatchObject({
    workflows: [
      { id: 1, path: ".github/workflows/deploy.yml", state: "active" },
      { name: "CI", state: "disabled_manually" },
    ],
    hasMore: false,
  });
});

test("get_run_log ends with the error that broke the job", async () => {
  expect((await call("get_run", { run: 900 })).jobs).toMatchObject([
    { id: 1, failedSteps: ["Run test"] },
  ]);

  const { jobs, otherFailedJobs } = await call("get_run_log", { run: 900 });
  expect(otherFailedJobs).toEqual([]);
  expect(jobs).toHaveLength(1);
  expect(jobs[0]).toMatchObject({
    ...{ id: 1, name: "test", failedSteps: ["Run test"] },
    ...{ endsAtLine: 303, totalLines: 305, truncated: true },
  });
  const lines = jobs[0].log.split("\n");
  expect(lines).toHaveLength(200);
  // Without colors and times, and without what came after.
  expect(lines.slice(-3)).toEqual([
    "test 299 passed",
    "✗ ädd works",
    "##[error]Process completed with exit code 1.",
  ]);
  const whole = await call("get_run_log", { run: 900, lines: 2000 });
  expect(whole.jobs[0].truncated).toBe(false);
  expect(whole.jobs[0].log).toStartWith("##[group]Run bun test\ntest 0 passed");
});

test("the way from all repos to a failed build needs no name and no ID", async () => {
  const { repos } = await call("list_repos", { limit: 200 });
  const withRuns = await Promise.all(
    repos.map(async ({ nameWithOwner: repo }: { nameWithOwner: string }) => {
      const failed = { repo, status: "failure" };
      const found = await call("list_runs", failed).catch(() => ({ runs: [] }));
      return found.runs.map(({ id }: { id: number }) => ({ repo, run: id }));
    }),
  );
  const [failed] = withRuns.flat();
  expect(withRuns.flat()).toContainEqual({ repo: REPO, run: 900 });
  const { jobs } = await call("get_run_log", failed);
  expect(jobs[0].log).toEndWith("exit code 1.");
});

test("get_run_log reads three failed jobs, or the one that's asked for", async () => {
  const many = await call("get_run_log", { run: 902, lines: 1 });
  expect(many.jobs.map(({ id }: { id: number }) => id)).toEqual([5, 6, 7]);
  expect(many.otherFailedJobs).toEqual([{ id: 8, name: "test 8" }]);

  const one = await call("get_run_log", { run: 901, job: 2 });
  expect(one.jobs).toMatchObject([
    { conclusion: "success", log: "Building\nBuilt.", truncated: false },
  ]);

  expect(await errorOf("get_run_log", { run: 901 })).toBe(
    `not_found: No job has failed in workflow run 901 in ${REPO}. For another job's log, say which job. github_get_run shows its jobs with their ids.`,
  );
  expect(await errorOf("get_run_log", { run: 901, job: 1 })).toStartWith(
    `not_found: Workflow run 901 in ${REPO} has no job 1.`,
  );
  // GitHub deletes them after a while.
  expect(await errorOf("get_run_log", { run: 901, job: 4 })).toBe(
    `not_found: GitHub has no log of job 4 in ${REPO}, or the App can't see it.`,
  );
  // Only where GitHub is known to keep them.
  const strange = await errorOf("get_run_log", { run: 901, job: 3 });
  expect(strange).toStartWith("upstream: GitHub didn't say where");
  expect(strange).not.toContain("SECRET");
});
