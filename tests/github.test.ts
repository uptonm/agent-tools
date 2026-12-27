import { afterAll, beforeAll, expect, test } from "bun:test";
import { github } from "@agent-tools/github";
import { rerouteGithub } from "./fake-github";
import { HIDDEN_REPO, PUBLIC_REPO, REPO, repo } from "./fake-github-data";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";
import { GITHUB_LOOKS } from "./github-cases";
import { ALL_ON } from "./switch-repos-on";

const fake = startFakeGithub();
let undo: () => void;
beforeAll(() => {
  undo = rerouteGithub(fake.url);
});
afterAll(async () => {
  undo();
  await fake.stop();
});

/** An App made by hand and installed, with these permissions. */
function createApp(permissions: Record<string, string> = PERMISSIONS) {
  const { app, pem } = fake.register({ permissions });
  app.isInstalled = true;
  const credential = { appId: String(app.id), privateKey: pem };
  const installationId = String(app.id * 10);
  const saved = {
    ...{ ...credential, installationId, defaultRepo: REPO },
    reposOn: ALL_ON,
  };
  return { app, credential, saved };
}
const { saved: working } = createApp();
const { connection } = github;
if (connection?.kind !== "installed") throw new Error("GitHub has no App.");

async function call(name: string, input: object = {}, saved: object = working) {
  const tool = github.tools.find((each) => each.name === `github_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  const keys = { read: async () => ({ ...saved }) };
  const context = { userId: "user_owner", keys };
  // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it needs.
  return ((await tool.run(input, context)) as any).content;
}

async function errorOf(running: Promise<unknown>): Promise<string> {
  const error = await running.then(
    () => undefined,
    (reason) => reason,
  );
  return `${error?.code}: ${error?.message}`;
}

const numbersIn = (rows: { number: number }[]) =>
  rows.map(({ number }) => number);

test("get_repo", async () => {
  expect(await call("get_repo")).toEqual({
    name: "widgets",
    nameWithOwner: REPO,
    description: null,
    defaultBranch: "main",
    visibility: "private",
    isPrivate: true,
    isArchived: false,
    isFork: false,
    url: `https://github.com/${REPO}`,
    pushedAt: "2026-01-01T00:01:00Z",
  });
});

test("list_prs filters by state and author", async () => {
  const list = async (input: object) =>
    numbersIn((await call("list_prs", input)).pullRequests);
  expect(await list({})).toEqual([4, 3]);
  expect(await list({ state: "merged" })).toEqual([2]);
  expect(await list({ state: "closed" })).toEqual([2, 1]);
  expect(await list({ state: "all", author: "mona" })).toEqual([3]);
  expect(await list({ author: "app/dependabot" })).toEqual([4]);

  const { pullRequests, hasMore } = await call("list_prs", { limit: 1 });
  expect(hasMore).toBe(true);
  expect(pullRequests[0]).toMatchObject({
    author: "app/dependabot",
    headRef: "branch-4",
    baseRef: "main",
    isDraft: false,
  });
});

test("get_pr takes a number, a #number or a URL", async () => {
  const pr = await call("get_pr", { pr: "3" });
  expect(pr).toMatchObject({
    number: 3,
    bodyTruncated: true,
    reviewDecision: "CHANGES_REQUESTED",
    mergeStateStatus: "CLEAN",
    reviews: [{ author: "hubot", state: "CHANGES_REQUESTED" }],
    labels: ["bug"],
    // Its own link and the repeated one are left out.
    stackLinks: [`https://github.com/${REPO}/pull/2`],
  });
  expect(pr.body).toHaveLength(20_000);

  const url = `https://github.com/${REPO}/pull/3/files`;
  const elsewhere = { ...working, defaultRepo: "octo/nope" };
  expect(await call("get_pr", { pr: "#3" })).toEqual(pr);
  expect(await call("get_pr", { pr: url }, elsewhere)).toEqual(pr);

  // The author's account is gone.
  expect((await call("get_pr", { pr: "1" })).author).toBeNull();
});

test("get_pr_checks reads every page and counts only the newest attempt", async () => {
  expect(await call("get_pr_checks", { pr: "3" })).toEqual({
    total: 6,
    pass: 1,
    fail: 2,
    pending: 1,
    skipped: 1,
    cancelled: 1,
    failing: [
      {
        name: "lint",
        workflow: "CI",
        url: `https://github.com/${REPO}/runs/3`,
      },
      { name: "deploy", workflow: null, url: null },
    ],
    truncated: false,
  });
  expect(await call("get_pr_checks", { pr: "4" })).toMatchObject({ total: 0 });
});

test("get_pr_diff caps the patch, or lists every file", async () => {
  const small = await call("get_pr_diff", { pr: "3" });
  expect(small).toEqual({
    patch: "diff --git a/a.ts b/a.ts\n+added\n",
    truncated: false,
  });

  const large = await call("get_pr_diff", { pr: "4" });
  expect(large.truncated).toBe(true);
  // One byte short of the cap: the last character didn't fit whole.
  expect(Buffer.byteLength(large.patch)).toBe(262_143);
  expect(large.patch).not.toContain("\uFFFD");

  const { files, truncated } = await call("get_pr_diff", {
    pr: "3",
    nameOnly: true,
  });
  expect(files).toHaveLength(101);
  expect(truncated).toBe(false);

  expect(await errorOf(call("get_pr_diff", { pr: "2" }))).toBe(
    `upstream: GitHub won't show the diff of ${REPO}#2: it is too large.`,
  );
});

test("list_runs and get_run", async () => {
  const ids = async (input: object) =>
    (await call("list_runs", input)).runs.map(({ id }: { id: number }) => id);
  expect(await ids({})).toEqual([900, 901, 902]);
  expect(await ids({ branch: "dev" })).toEqual([902]);
  expect(await ids({ status: "failure" })).toEqual([900]);
  expect((await call("list_runs", { limit: 2 })).hasMore).toBe(true);

  expect(await call("get_run", { run: 900 })).toMatchObject({
    id: 900,
    workflow: "CI",
    conclusion: "failure",
    attempt: 2,
    durationSeconds: 120,
    jobs: [{ name: "test", conclusion: "failure", durationSeconds: 60 }],
    jobsTruncated: false,
  });
});

test("list_issues and get_issue", async () => {
  const list = async (input: object) =>
    numbersIn((await call("list_issues", input)).issues);
  expect(await list({})).toEqual([12, 11]);
  expect(await list({ label: "bug" })).toEqual([11]);
  expect(await list({ state: "all", label: "bug" })).toEqual([11, 10]);
  expect(await list({ state: "closed" })).toEqual([10]);

  const issue = await call("get_issue", { issue: "#11" });
  expect(issue).toMatchObject({
    number: 11,
    labels: ["bug"],
    assignees: ["hubot"],
    milestone: "v2",
    body: "It broke.",
    totalComments: 25,
    commentsTruncated: true,
  });
  expect(issue.comments).toHaveLength(20);
  expect(issue.comments[0].body).toBe("Comment 5");
  expect(issue.comments[19].body).toHaveLength(4_000);
  expect(issue.comments[19].bodyTruncated).toBe(true);
});

const PUBLISHED = [
  { tag: "v2.0.0-rc.1", prerelease: true, draft: false },
  { tag: "v1.0.0", prerelease: false, draft: false },
];

test("list_releases, with the drafts", async () => {
  const all = await call("list_releases");
  expect(all).toEqual({ releases: expect.anything() });
  expect(all.releases).toMatchObject([
    { tag: "v2.1.0", name: "Not yet", draft: true, publishedAt: null },
    ...PUBLISHED,
  ]);
  expect((await call("list_releases", { limit: 1 })).releases).toHaveLength(1);
});

test("list_releases says so when it can't see the drafts", async () => {
  const reads = createApp({ metadata: "read", contents: "read" }).saved;
  const published = {
    note: expect.stringContaining("Drafts aren't included."),
    releases: PUBLISHED.map((each) => expect.objectContaining(each)),
  };
  expect(await call("list_releases", {}, reads)).toEqual(published);
  // Somebody else's repo, whatever the App may do in its own.
  const input = { repo: PUBLIC_REPO };
  expect(await call("list_releases", input)).toEqual(published);
});

test("search_code searches everywhere unless told where", async () => {
  const asked = async (input: object) =>
    (await call("search_code", input)).matches[0].fragments[0];
  // The default repo doesn't narrow it down without saying so.
  expect(await asked({ query: "a b" })).toBe("a b");
  expect(await asked({ query: "a", owner: "octo", repo: REPO })).toBe(
    `a user:octo repo:${REPO}`,
  );

  const { matches, hasMore } = await call("search_code", {
    query: "a",
    limit: 1,
  });
  expect(hasMore).toBe(true);
  expect(matches[0]).toMatchObject({ repo: REPO, path: "src/a.ts" });
  expect(matches[0].fragments).toHaveLength(3);
  expect(matches[0].fragments[1]).toHaveLength(300);
});

test("search_code says when private repos are left out", async () => {
  const noteFor = async (input: object) =>
    (await call("search_code", input)).note;
  const note =
    "Private repos aren't included, because no repo was named. Name a repo to search it, private or not. The owner's own repos that aren't switched on for Agent Tools are left out.";
  expect(await noteFor({ query: "a" })).toBe(note);
  expect(await noteFor({ query: "a", owner: "octo" })).toBe(note);
  expect(await noteFor({ query: "a", repo: REPO })).toBeUndefined();
  expect(await noteFor({ query: `a repo:${REPO}` })).toBeUndefined();
});

test("get_summary is about the person it's asked about", async () => {
  expect(await call("get_summary", { username: "mona" })).toMatchObject({
    repo: REPO,
    openPrs: [
      {
        number: 3,
        headRef: "branch-3",
        checks: { fail: 1, failing: [{ name: "lint" }], truncated: true },
      },
    ],
    reviewRequested: [{ number: 4, author: "app/dependabot" }],
    failedRuns: [{ id: 900 }],
  });
  const other = await call("get_summary", { username: "hubot" });
  expect(other).toMatchObject({ openPrs: [], reviewRequested: [] });

  for (const username of ["@me", "mona repo:octo/secret"]) {
    const refused = await errorOf(call("get_summary", { username }));
    expect(refused).toStartWith("invalid_input:");
  }
});

test("a repo that isn't on looks like one that doesn't exist", async () => {
  const lookFor = (repo: string) =>
    Promise.all([
      errorOf(call("get_repo", { repo })),
      errorOf(call("list_prs", { repo, author: "mona" })),
      errorOf(call("list_issues", { repo })),
      errorOf(call("list_runs", { repo })),
      errorOf(call("list_releases", { repo })),
    ]);
  for (const repo of [HIDDEN_REPO, "octo/nope"]) {
    const expected = `not_allowed: ${repo} isn't switched on for Agent Tools. The owner does that on the Connectors page, under GitHub.`;
    expect(new Set(await lookFor(repo))).toEqual(new Set([expected]));
  }
  expect(await errorOf(call("get_issue", { issue: "99" }))).toBe(
    `not_found: GitHub has no issue ${REPO}#99, or the App can't see it.`,
  );
});

test.each([
  ["get_repo", { repo: "octo/.." }],
  ["get_repo", { repo: "octo/widgets/../../user" }],
  ["get_repo", { repo: "widgets" }],
  ["get_pr", { pr: `https://github.com/${REPO}/issues/3` }],
  ["get_pr", { pr: `https://example.com/${REPO}/pull/3` }],
  ["get_pr", { pr: "0" }],
  ["get_issue", { issue: "3; drop" }],
  ["get_run", { run: 1.5 }],
  ["list_prs", { limit: 101 }],
  ["search_code", { query: " " }],
  ["search_code", { query: "a", owner: "octo repo:x/y" }],
])("%s refuses %p", async (name, input) => {
  expect(await errorOf(call(name, input))).toStartWith("invalid_input:");
});

test("without a repo or a default one, it asks which", async () => {
  const { defaultRepo, ...saved } = working;
  expect(await errorOf(call("get_repo", {}, saved))).toStartWith(
    "invalid_input: Say which repo",
  );
});

test("reading is enough for every tool that looks", async () => {
  // These two get by with what every App has.
  const names = [
    ...GITHUB_LOOKS.map(([name]) => name),
    "get_repo",
    "list_repos",
  ];
  const looks = github.tools.filter(({ effect }) => effect === "read");
  expect(names.map((name) => `github_${name}`).toSorted()).toEqual(
    looks.map(({ name }) => name).toSorted(),
  );
  const { workflows, ...most } = PERMISSIONS;
  const reading = Object.keys(most).map((name) => [name, "read"]);
  const { saved } = createApp(Object.fromEntries(reading));
  for (const [name, input] of GITHUB_LOOKS) await call(name, input, saved);
  await call("get_repo", {}, saved);
  await call("list_repos", {}, saved);
});

test("a tool that only looks gets a token that can't change anything", async () => {
  const { workflows, ...most } = PERMISSIONS;
  const canRead = Object.fromEntries(
    Object.keys(most).map((name) => [name, "read"]),
  );
  // One token for each call, and one request for it.
  fake.given.length = 0;
  fake.givenFor.length = 0;
  fake.asked.length = 0;
  await call("get_repo");
  expect(fake.given).toEqual([canRead]);
  expect(fake.asked).toHaveLength(2);

  const others = GITHUB_LOOKS.filter(([name]) => name !== "list_releases");
  for (const [name, input] of others) await call(name, input);
  await call("list_repos");
  await github.status({
    userId: "user_owner",
    keys: { read: async () => ({ ...working }) },
  });
  expect(new Set(fake.given.map((each) => JSON.stringify(each)))).toEqual(
    new Set([JSON.stringify(canRead)]),
  );
  expect(fake.givenFor).toEqual([]);

  // An App that wasn't given everything still gets one for what it has.
  fake.given.length = 0;
  const { saved } = createApp({ metadata: "read", contents: "write" });
  await call("list_tags", {}, saved);
  expect(fake.given).toEqual([{ metadata: "read", contents: "read" }]);
});

test("only the drafts take a token that may write, for that repo and one request", async () => {
  fake.given.length = 0;
  fake.asked.length = 0;
  await call("list_releases");
  expect(fake.given).toEqual([
    expect.objectContaining({ contents: "read" }),
    { contents: "write" },
  ]);
  expect(fake.givenTo.at(-1)).toEqual([repo.id]);
  expect(fake.asked).toEqual([
    `/app/installations/${working.installationId}/access_tokens`,
    `/app/installations/${working.installationId}/access_tokens`,
    `/repos/${REPO}/releases`,
  ]);
});

test.each(GITHUB_LOOKS)(
  "%s names the permission it's missing",
  async (name, input, needs) => {
    const labels: Record<string, string> = {
      pull_requests: "Pull requests",
      checks: "Checks",
      statuses: "Commit statuses",
      actions: "Actions",
      issues: "Issues",
      contents: "Contents",
    };
    const only = Object.fromEntries(needs.map((need) => [need, "read"]));
    await call(name, input, createApp({ metadata: "read", ...only }).saved);

    for (const need of needs) {
      const { [need as keyof typeof PERMISSIONS]: _, ...rest } = PERMISSIONS;
      const error = await errorOf(call(name, input, createApp(rest).saved));
      expect(error).toStartWith(
        `unauthorized: The GitHub App is missing a permission: ${labels[need]} (read).`,
      );
    }
  },
);

test("an App that isn't usable says why, without quoting the key or GitHub", async () => {
  const { app, credential, saved } = createApp();
  const other = createApp().saved;
  const repo = (fields: object) =>
    errorOf(call("get_repo", {}, { ...saved, ...fields }));

  const rejected = "unauthorized: GitHub rejected the App's ID or private key.";
  expect(await repo({ appId: "999999" })).toBe(rejected);
  expect(await repo({ privateKey: other.privateKey })).toBe(rejected);
  expect(await repo({ privateKey: "not a key" })).toBe(
    "unauthorized: That isn't a private key. Use the whole .pem file from GitHub.",
  );
  expect(await repo({ privateKey: "" })).toStartWith("missing_key:");

  app.isSuspended = true;
  expect(await repo({})).toContain("is suspended");
  app.isInstalled = false;
  expect(await repo({})).toStartWith(
    "missing_key: The GitHub App isn't installed there any more.",
  );
  // The key itself is fine, so it can be saved before the App is installed.
  await connection.app.check(credential);
  expect(await connection.find(credential)).toBeUndefined();
});

test("rate limits and refused searches", async () => {
  expect(await errorOf(call("search_code", { query: "slow down" }))).toBe(
    "rate_limited: GitHub's rate limit is used up. Try again after 1970-01-01T00:00:00.000Z.",
  );
  const elsewhere = { query: "a", repo: "mona/nope" };
  expect(await errorOf(call("search_code", elsewhere))).toBe(
    "invalid_input: GitHub can't run the code search.",
  );
});

test("a request is tried twice when GitHub is down", async () => {
  fake.goDown(1);
  expect(await call("get_repo")).toMatchObject({ nameWithOwner: REPO });
  fake.goDown(2);
  expect(await errorOf(call("list_prs"))).toBe(
    "upstream: GitHub returned 502.",
  );
});

test("only a private App's installation on its owner's account is taken", async () => {
  const { app, credential, saved } = createApp();
  // The fake lists a stranger's installation first.
  expect(await connection.find(credential)).toEqual({
    installationId: saved.installationId,
  });
  // When GitHub doesn't say, it isn't taken for a private one.
  fake.goDown(1);
  expect(await errorOf(connection.find(credential))).toBe(
    "rate_limited: GitHub is getting too many requests from this server's address, so it didn't say whether the App is private. Nothing is wrong with the App. Try again later.",
  );
  app.isPublic = true;
  expect(await errorOf(connection.find(credential))).toStartWith(
    "unauthorized: This GitHub App is public",
  );
});

test("status says whose account it is and how many repos are on", async () => {
  const status = (saved: Record<string, string>) =>
    github.status({ userId: "user_owner", keys: { read: async () => saved } });
  expect(await status(working)).toEqual({
    account: "octo",
    app: "app-1000",
    repos: "35 on",
    warning: null,
  });

  const { contents, checks, ...rest } = PERMISSIONS;
  expect(await errorOf(status(createApp(rest).saved))).toBe(
    "missing_key: The GitHub App is missing permissions: Contents (read), Checks (read).",
  );

  // An App from before the tools that change something. The others still work.
  const { workflows, ...most } = PERMISSIONS;
  const old = createApp({ ...most, contents: "read", issues: "read" }).saved;
  expect(await status(old)).toMatchObject({
    account: "octo",
    warning:
      "The App may not change these on GitHub: Contents, Issues, Workflows. Tools that do need Read and write for them.",
  });
});

test("the owner check finds missing write grants and grants for enabled API tools", async () => {
  const { app, saved } = createApp({ ...PERMISSIONS, actions: "read" });
  app.requestedPermissions = { ...PERMISSIONS, deployments: "read" };
  const context = { userId: "user_owner", keys: { read: async () => saved } };
  const deployments = "github_api_repos_list_deployments";
  const current = await github.inspect?.(context, new Set([deployments]));
  expect(current?.facts.account).toBe("octo");
  expect(current?.approvalPage).toBe(
    `https://github.com/settings/installations/${saved.installationId}`,
  );
  expect(current?.approvalGrants).toEqual([
    { label: "Actions", level: "read and write" },
    { label: "Deployments", level: "read" },
  ]);
  expect(current?.canApproveAll).toBe(true);
  expect(current?.grants.filter(({ granted }) => !granted)).toEqual([
    {
      label: "Actions",
      level: "read and write",
      granted: false,
      tools: [
        "github_start_workflow",
        "github_rerun_workflow",
        "github_cancel_workflow",
      ],
    },
    {
      label: "Deployments",
      level: "read",
      granted: false,
      tools: [deployments],
    },
  ]);
  const withoutApi = await github.inspect?.(context, new Set());
  expect(withoutApi?.approvalGrants).toEqual(current?.approvalGrants);
  expect(
    withoutApi?.grants
      .filter(({ granted }) => !granted)
      .map(({ label }) => label),
  ).toEqual(["Actions"]);
  const complete = await github.inspect?.(
    { ...context, keys: { read: async () => working } },
    new Set(),
  );
  expect(complete?.grants.every(({ granted }) => granted)).toBe(true);
  expect(
    complete?.grants.find(({ label }) => label === "Actions")?.tools,
  ).toContain("github_list_runs");
});
