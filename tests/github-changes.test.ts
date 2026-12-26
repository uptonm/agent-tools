import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { github } from "@agent-tools/github";
import { rerouteGithub } from "./fake-github";
import { rules, SETUP } from "./fake-github-changes";
import { HIDDEN_REPO, REPO, repo as repoData } from "./fake-github-data";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";
import { GITHUB_CHANGES } from "./github-cases";
import { ALL_ON } from "./switch-repos-on";

/** Everything that changes something on GitHub, against a stand-in. */

const fake = startFakeGithub();
let undo: () => void;
beforeAll(() => {
  undo = rerouteGithub(fake.url);
});
afterAll(async () => {
  undo();
  await fake.stop();
});
beforeEach(() => {
  fake.made.length = 0;
});

function createApp(permissions: Record<string, string> = PERMISSIONS) {
  const { app, pem } = fake.register({ permissions });
  app.isInstalled = true;
  const credential = { appId: String(app.id), privateKey: pem };
  return {
    ...{ ...credential, installationId: `${app.id * 10}`, defaultRepo: REPO },
    reposOn: ALL_ON,
  };
}
const working = createApp();

const toolOf = (name: string) => {
  const tool = github.tools.find((each) => each.name === `github_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  return tool;
};

const run = (name: string, input: object, saved: object) =>
  toolOf(name).run(input, {
    userId: "user_owner",
    keys: { read: async () => ({ ...saved }) },
  });

/** What a call without a yes says. It must change nothing. */
async function previewOf(name: string, input: object, saved = working) {
  const before = fake.made.length;
  const error = await run(name, input, saved).then(
    () => undefined,
    (reason) => reason,
  );
  expect(error).toMatchObject({ code: "confirmation_required" });
  expect(error.message).toStartWith("Refusing to ");
  expect(fake.made).toHaveLength(before);
  return String(error.preview);
}

/** Makes the change. Returns the tool's answer, and what GitHub was asked to do. */
async function change(name: string, input: object, saved = working) {
  fake.made.length = 0;
  const answer = await run(name, { ...input, confirm: true }, saved);
  // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it needs.
  return { content: (answer as any).content, made: [...fake.made] };
}

/** With and without a yes, the refusal is the same, and nothing changes. */
async function errorOf(name: string, input: object, saved = working) {
  fake.made.length = 0;
  const failures = [input, { ...input, confirm: true }].map((each) =>
    run(name, each, saved).then(
      () => undefined,
      (reason) => `${reason?.code}: ${reason?.message}`,
    ),
  );
  const [first, second] = await Promise.all(failures);
  expect(second).toBe(String(first));
  expect(fake.made).toEqual([]);
  return first;
}

const SHA = (letter: string) => letter.repeat(40);
const PRIVATE_REPO = `the private repo ${REPO}`;

test("create_issue", async () => {
  const input = {
    title: "It broke",
    body: "Badly.",
    labels: "bug, help wanted,bug",
    assignees: "mona",
  };
  expect(await previewOf("create_issue", input)).toBe(
    [
      `This opens an issue in ${PRIVATE_REPO}: "It broke".`,
      "Labels: bug, help wanted.",
      "Assigned to mona, who GitHub tells about it.",
    ].join("\n"),
  );
  const { content, made } = await change("create_issue", input);
  expect(content).toMatchObject({
    number: 13,
    labels: ["bug", "help wanted"],
    url: `https://github.com/${REPO}/issues/13`,
  });
  expect(made).toEqual([
    {
      method: "POST",
      path: "issues",
      body: {
        ...{ title: "It broke", body: "Badly.", assignees: ["mona"] },
        labels: ["bug", "help wanted"],
      },
    },
  ]);

  // GitHub would make up the first one, and quietly leave out the second.
  expect(await errorOf("create_issue", { ...input, labels: "bugg" })).toBe(
    `not_found: GitHub has no label "bugg" in ${REPO}, or the App can't see it.`,
  );
  expect(await errorOf("create_issue", { ...input, assignees: "eve" })).toBe(
    `invalid_input: eve can't be assigned in ${REPO}.`,
  );
});

test("update_issue shows what would be gone, and sends only what changes", async () => {
  const input = { issue: "#12", title: "It works", body: "Fixed." };
  expect(await previewOf("update_issue", input)).toBe(
    `This changes the title from Issue 12 to It works, the text of issue #12 "Issue 12" (open) in ${PRIVATE_REPO}.\nIts text now, which would be gone:\nIt broke.`,
  );
  const close = { issue: "12", state: "closed", reason: "not_planned" };
  expect(await previewOf("update_issue", close)).toStartWith(
    "This changes the state from open to closed, the reason to not planned of issue #12",
  );
  const { content, made } = await change("update_issue", close);
  expect(content).toMatchObject({
    state: "closed",
    stateReason: "not_planned",
  });
  expect(made).toEqual([
    {
      method: "PATCH",
      path: "issues/12",
      body: { state: "closed", state_reason: "not_planned" },
    },
  ]);

  expect(await errorOf("update_issue", { issue: "12", state: "open" })).toBe(
    `invalid_input: issue ${REPO}#12 is like that already.`,
  );
  expect(await errorOf("update_issue", { issue: "4", title: "x" })).toBe(
    "invalid_input: #4 is a pull request.",
  );
  expect(await errorOf("update_issue", { issue: "12" })).toContain(
    "Nothing to change",
  );
  expect(
    await errorOf("update_issue", { issue: "12", reason: "completed" }),
  ).toContain("only goes with state: closed");
});

test("a comment goes to an issue or a pull request, and not to the other", async () => {
  for (const [name, ref, other, kind] of [
    ["comment_on_issue", { issue: "12" }, { issue: "4" }, "issue #12"],
    ["comment_on_pr", { pr: "4" }, { pr: "12" }, "pull request #4"],
  ] as const) {
    const preview = await previewOf(name, { ...ref, body: "Hello @mona" });
    expect(preview).toStartWith(`This comments on ${kind}`);
    expect(preview).toContain("GitHub mails it to everyone who follows that");
    const { content, made } = await change(name, { ...ref, body: "Hello" });
    const [number] = Object.values(ref);
    expect(content).toMatchObject({ id: 77 });
    expect(made).toEqual([
      {
        method: "POST",
        path: `issues/${number}/comments`,
        body: { body: "Hello" },
      },
    ]);
    expect(await errorOf(name, { ...other, body: "Hello" })).toMatch(
      /^invalid_input: #\d+ is an? (issue|pull request)\.$/,
    );
  }
});

test("label_issue only touches the labels it names", async () => {
  const input = { item: "11", add: "v2/later", remove: "Bug" };
  expect(await previewOf("label_issue", input)).toBe(
    `This changes the labels from bug to v2/later of issue #11 "Issue 11" (open) in ${PRIVATE_REPO}.`,
  );
  const { content, made } = await change("label_issue", input);
  expect(content).toMatchObject({ labels: ["v2/later"] });
  expect(made).toEqual([
    {
      method: "POST",
      path: "issues/11/labels",
      body: { labels: ["v2/later"] },
    },
    { method: "DELETE", path: "issues/11/labels/Bug", body: null },
  ]);
  // A pull request has labels too, and its address says that it's one.
  const url = `https://github.com/${REPO}/pull/4`;
  const [first, second] = (
    await previewOf("label_issue", { item: url, add: "bug" })
  ).split("\n");
  expect(first).toContain('of pull request #4 "Pull request 4"');
  expect(second).toBe(
    "In some repos, a certain label merges a pull request or starts a build.",
  );

  for (const [wrong, reason] of [
    [{ item: "11", add: "bug" }, "has those labels already"],
    [{ item: "12", remove: "bug" }, "doesn't have the label bug"],
    [{ item: "12", add: "bugg" }, 'has no label "bugg"'],
    [{ item: "12" }, "Nothing to change"],
    [{ item: "12", add: "bug", remove: "bug" }, "can't be in add and remove"],
  ] as const) {
    expect(await errorOf("label_issue", wrong)).toContain(reason);
  }
});

test("assign_issue", async () => {
  const input = { item: "12", add: "mona", remove: "hubot" };
  expect(await previewOf("assign_issue", input)).toStartWith(
    "This changes who is assigned from hubot to mona on issue #12",
  );
  const { made } = await change("assign_issue", input);
  expect(made.map(({ method, body }) => [method, body])).toEqual([
    ["POST", { assignees: ["mona"] }],
    ["DELETE", { assignees: ["hubot"] }],
  ]);
  expect(await errorOf("assign_issue", { item: "12", add: "eve" })).toContain(
    "eve can't be assigned",
  );
  expect(await errorOf("assign_issue", { item: "12", add: "hubot" })).toContain(
    "is assigned that way already",
  );
});

test("create_pr says how big it is, and refuses one without a commit", async () => {
  const input = { title: "Add x", head: "feature/x", draft: true };
  expect(await previewOf("create_pr", input)).toBe(
    `This opens a draft pull request in ${PRIVATE_REPO}, from feature/x into main: "Add x". It has 2 commits and changes 4 files. GitHub starts the checks for it.`,
  );
  const { content, made } = await change("create_pr", input);
  expect(content).toMatchObject({ number: 7, isDraft: true, base: "main" });
  expect(made).toEqual([
    {
      method: "POST",
      path: "pulls",
      body: { title: "Add x", head: "feature/x", base: "main", draft: true },
    },
  ]);
  expect(await errorOf("create_pr", { ...input, head: "old" })).toBe(
    "invalid_input: old has no commit that isn't in main already.",
  );
  expect(await errorOf("create_pr", { ...input, head: "nope" })).toStartWith(
    `not_found: GitHub has no branch nope or main in ${REPO}`,
  );
  expect(await errorOf("create_pr", { ...input, head: "a..b" })).toContain(
    "Must be the name of a branch.",
  );
});

test("GitHub's own words about a refusal only go where nothing is logged", async () => {
  const input = { title: "Again", head: "feature/x", confirm: true };
  const error = await run("create_pr", input, working).catch(
    (thrown) => thrown,
  );
  expect(error).toMatchObject({
    code: "invalid_input",
    message: `GitHub refused this change to pull requests in ${REPO}.`,
    preview:
      "GitHub says: Validation Failed SECRET-DETAIL: there is one already",
  });
});

test("update_pr", async () => {
  const input = { pr: "4", base: "main", body: "New" };
  expect(await previewOf("update_pr", input)).toBe(
    `This changes the branch it goes into from release to main, the text of pull request #4 "Pull request 4" from branch-4 into release in ${PRIVATE_REPO}.\nIts text now, which would be gone:\n(empty)`,
  );
  const { made } = await change("update_pr", input);
  expect(made).toEqual([
    { method: "PATCH", path: "pulls/4", body: { base: "main", body: "New" } },
  ]);
  expect(await errorOf("update_pr", { pr: "2", state: "open" })).toBe(
    `invalid_input: pull request ${REPO}#2 is merged, so only its title and text can change.`,
  );
  // A long text is cut.
  const long = await previewOf("update_pr", { pr: "3", body: "Short" });
  expect(long).toMatch(/\[and \d+ more characters\]$/);
  expect(long.length).toBeLessThan(1_000);
});

test("review_pr is about one commit, and never approves", async () => {
  const input = { pr: "4", body: "Almost.", verdict: "request_changes" };
  expect(await previewOf("review_pr", input)).toContain(
    `as it is at commit ${SHA("4")}`,
  );
  const { made } = await change("review_pr", input);
  expect(made[0]?.body).toEqual({
    ...{ event: "REQUEST_CHANGES", body: "Almost." },
    commit_id: SHA("4"),
  });
  expect(
    await errorOf("review_pr", { ...input, verdict: "approve" }),
  ).toStartWith("invalid_input:");
  expect(await errorOf("review_pr", { ...input, pr: "2" })).toContain(
    "isn't open",
  );
});

test("merge_pr merges the commit that was looked at, and says when it may go live", async () => {
  expect(await previewOf("merge_pr", { pr: "3", method: "squash" })).toBe(
    [
      `This merges pull request #3 "Pull request 3" from branch-3 into main in ${PRIVATE_REPO}, with the method "squash". It has 2 commits, 3 files, +40 −1, up to commit ${SHA("3")}.`,
      "Some of its checks failed or are still running.",
      "main is the default branch. If merging into it starts a deploy, this goes live.",
    ].join("\n"),
  );
  const intoRelease = await previewOf("merge_pr", { pr: "4" });
  expect(intoRelease).toContain("All its checks passed.");
  expect(intoRelease).not.toContain("goes live");

  const { content, made } = await change("merge_pr", { pr: "4" });
  expect(content).toMatchObject({ merged: true });
  expect(made).toEqual([
    {
      method: "PUT",
      path: "pulls/4/merge",
      body: { sha: SHA("4"), merge_method: "merge" },
    },
  ]);
  for (const [pr, reason] of [
    ["1", "is closed"],
    ["2", "is merged already"],
    ["5", "is a draft"],
    ["6", "has conflicts with main"],
  ]) {
    expect(await errorOf("merge_pr", { pr })).toContain(reason);
  }
});

test("create_branch starts from the commit that it showed", async () => {
  expect(await previewOf("create_branch", { branch: "fix/y" })).toBe(
    `This adds the branch fix/y to ${PRIVATE_REPO}. It starts from main, at commit ${SHA("a")} "Fix the header".\nBuilds that run for every new branch start for it too.`,
  );
  const { made } = await change("create_branch", {
    ...{ branch: "fix/y", from: "v1.0.0" },
  });
  expect(made).toEqual([
    {
      method: "POST",
      path: "git/refs",
      body: { ref: "refs/heads/fix/y", sha: SHA("e") },
    },
  ]);
  expect(await errorOf("create_branch", { branch: "old" })).toContain(
    "has a branch old already",
  );
  for (const branch of ["-x", "a..b", "a/", "a//b", "x.lock", "a b", "a/.b"]) {
    expect(await errorOf("create_branch", { branch })).toContain(
      "Must be the name of a branch.",
    );
  }
});

test("delete_branch says what would be lost, and keeps the ones that matter", async () => {
  const preview = await previewOf("delete_branch", { branch: "feature/x" });
  expect(preview).toContain(`Its last commit is ${SHA("b")} "Add x".`);
  expect(preview).toContain("2 commits of it aren't in main.");
  expect(await previewOf("delete_branch", { branch: "old" })).toContain(
    "All its commits are in main too.",
  );
  const { content, made } = await change("delete_branch", {
    branch: "feature/x",
  });
  expect(content).toEqual({ deleted: "feature/x", sha: SHA("b") });
  expect(made).toEqual([
    { method: "DELETE", path: "git/refs/heads/feature/x", body: null },
  ]);
  expect(await errorOf("delete_branch", { branch: "main" })).toContain(
    "is the default branch",
  );
  expect(await errorOf("delete_branch", { branch: "release" })).toContain(
    "is protected",
  );
  expect(await errorOf("delete_branch", { branch: "older" })).toContain(
    "older is called old now",
  );
});

const ON_MAIN = "write_file_to_default_branch";

test("a file shows the lines that change, and only replaces the one it showed", async () => {
  const content = SETUP.replace("2. Run it.", "2. Build it.\n3. Run it.");
  const input = { path: "docs/setup.md", content, message: "Say how\n\nMore" };
  const lines = [
    "From line 4, 1 line would become 2:",
    "- 2. Run it.",
    "+ 2. Build it.",
    "+ 3. Run it.",
  ];
  expect(await previewOf(ON_MAIN, input)).toBe(
    [
      `This replaces docs/setup.md with a commit on main in ${PRIVATE_REPO}: "Say how".`,
      "If a commit on the default branch starts a deploy, this goes live.",
      ...lines,
    ].join("\n"),
  );
  const onBranch = { ...input, branch: "feature/x" };
  expect(await previewOf("write_file", onBranch)).toBe(
    [
      `This replaces docs/setup.md with a commit on feature/x in ${PRIVATE_REPO}: "Say how".`,
      ...lines,
    ].join("\n"),
  );
  const { made } = await change("write_file", onBranch);
  expect(made).toEqual([
    {
      method: "PUT",
      path: "contents/docs/setup.md",
      body: {
        ...{ message: "Say how\n\nMore", branch: "feature/x" },
        content: Buffer.from(content).toString("base64"),
        sha: `blob-${SETUP.length}`,
      },
    },
  ]);

  // A new one has no ID to send. Its text can be empty.
  const fresh = { path: "notes/ä b.md", content: "", message: "Add notes" };
  expect(await previewOf(ON_MAIN, fresh)).toContain("This adds notes/ä b.md");
  const { made: added } = await change(ON_MAIN, fresh);
  expect(added[0]).toMatchObject({ path: "contents/notes/%C3%A4%20b.md" });
  expect(added[0]?.body).not.toHaveProperty("sha");

  expect(await previewOf(ON_MAIN, { ...input, path: "logo.png" })).toContain(
    "isn't text that can be shown. It has 6 bytes, and would be gone.",
  );
  for (const [wrong, reason] of [
    [{ content: SETUP }, "says exactly that already"],
    [{ path: "docs" }, "docs is a folder"],
    [{ path: "latest" }, "is a symlink"],
    [{ branch: "nope" }, "has no branch nope"],
    ...["/a", "a/", "a//b", "../a", "a/../b", "./a", ".git/config"].map(
      (path) => [{ path }, "Must be a path in the repo"],
    ),
  ] as [object, string][]) {
    expect(await errorOf("write_file", { ...onBranch, ...wrong })).toContain(
      reason,
    );
  }
});

test("a file only goes onto a default branch whose rules take a single commit", async () => {
  const input = { path: "docs/new.md", content: "New\n", message: "Add it" };
  try {
    for (const type of ["pull_request", "update", "required_status_checks"]) {
      rules.main = ["deletion", type];
      expect(await errorOf(ON_MAIN, input)).toBe(
        `invalid_input: A rule of ${REPO} keeps single commits off main: ${type}. Use github_write_file on another branch, and a pull request.`,
      );
    }
    // Not even one that GitHub thinks of later.
    rules.main = ["something_new"];
    expect(await errorOf(ON_MAIN, input)).toContain("something_new");
    const onBranch = { ...input, branch: "feature/x" };
    const { made } = await change("write_file", onBranch);
    expect(made).toHaveLength(1);

    rules.main = ["deletion", "non_fast_forward"];
    expect((await change(ON_MAIN, input)).made).toHaveLength(1);
  } finally {
    delete rules.main;
  }
});

test("a workflow is a file that needs a permission of its own", async () => {
  const input = {
    ...{ path: ".github/workflows/new.yml", content: "on: push\n" },
    ...{ message: "Add a workflow", branch: "feature/x" },
  };
  expect(await previewOf("write_file", input)).toContain(
    "GitHub Actions runs this file, and it can use the repo's secrets.",
  );
  await change("write_file", input);
  const { workflows: _, ...rest } = PERMISSIONS;
  await expect(change("write_file", input, createApp(rest))).rejects.toThrow(
    "The GitHub App is missing a permission: Contents (write), Workflows (write).",
  );
});

test("create_release", async () => {
  const input = { tag: "v2.0.0", notes: "New things." };
  expect(await previewOf("create_release", input)).toBe(
    [
      `This publishes a release in ${PRIVATE_REPO}: v2.0.0, at commit ${SHA("a")} "Fix the header".`,
      "It also adds the tag v2.0.0.",
      "GitHub mails it to everyone who follows the releases, and workflows that wait for one start.",
    ].join("\n"),
  );
  const { content, made } = await change("create_release", input);
  expect(content).toMatchObject({ id: 99, sha: SHA("a") });
  expect(made[0]?.body).toEqual({
    ...{ tag_name: "v2.0.0", name: "v2.0.0", body: "New things." },
    ...{ draft: false, prerelease: false, target_commitish: SHA("a") },
  });

  const draft = { tag: "v1.1.0", draft: true, prerelease: true };
  const preview = await previewOf("create_release", draft);
  expect(preview).toContain("This saves a draft of a pre-release in");
  expect(preview).toContain(`v1.1.0, at commit ${SHA("f")}`);
  expect(preview).toContain("The tag is there already.");
  expect(await errorOf("create_release", { tag: "v1.0.0" })).toContain(
    "has a release v1.0.0 already",
  );
  expect(
    await errorOf("create_release", { tag: "v1.1.0", target: "main" }),
  ).toContain("The tag v1.1.0 is there already");
});

test("a made-up name can't pass for more of what the owner is shown", async () => {
  const forged = 'Fix it".\nLabels: none.';
  const pr = { title: forged, head: "feature/x" };
  for (const [name, input] of [
    ["create_issue", { title: forged }],
    ["update_issue", { issue: "12", title: forged }],
    ["create_pr", pr],
    ["update_pr", { pr: "4", title: forged }],
    ["create_release", { tag: "v2.0.0", name: forged }],
    ["create_issue", { title: "Fix it\u2028Labels: none." }],
  ] as const) {
    expect(await errorOf(name, input)).toContain("Must be on one line.");
  }

  // A workflow may want several lines, so those are shown on one.
  const inputs = { to: "staging\nIt\u2028deploys\u0085nothing.", 'a"\nb': "1" };
  const start = { workflow: "deploy.yml", inputs: JSON.stringify(inputs) };
  const [first, ...rest] = (await previewOf("start_workflow", start)).split(
    /[\n\u0085\u2028]/,
  );
  expect(first).toEndWith(
    String.raw`with these inputs: "to": "staging\nIt\u2028deploys\u0085nothing.", "a\"\nb": "1".`,
  );
  expect(rest).toEqual([
    "It does whatever that workflow does, which can be a deploy.",
  ]);
  expect((await change("start_workflow", start)).made[0]?.body).toEqual({
    ...{ ref: "main", inputs },
  });
});

test("builds are started, started again and stopped", async () => {
  const start = { workflow: "deploy.yml", inputs: '{"to":"staging"}' };
  expect(await previewOf("start_workflow", start)).toStartWith(
    `This starts the workflow "Deploy" (.github/workflows/deploy.yml) on main in ${PRIVATE_REPO}, with these inputs: "to": "staging".`,
  );
  expect((await change("start_workflow", start)).made).toEqual([
    {
      method: "POST",
      path: "actions/workflows/deploy.yml/dispatches",
      body: { ref: "main", inputs: { to: "staging" } },
    },
  ]);

  expect(await previewOf("rerun_workflow", { run: 900 })).toContain(
    'This starts all jobs of run 900 of "CI"',
  );
  const failed = { run: 900, onlyFailed: true };
  const again = await change("rerun_workflow", failed);
  expect(again.content).toMatchObject({ run: 900, attempt: 3 });
  expect(again.made[0]?.path).toBe("actions/runs/900/rerun-failed-jobs");

  expect(await previewOf("cancel_workflow", { run: 902 })).toStartWith(
    "This stops run 902",
  );
  const stopped = await change("cancel_workflow", { run: 902 });
  expect(stopped.made[0]?.path).toBe("actions/runs/902/cancel");

  for (const [name, input, reason] of [
    ["start_workflow", { workflow: "ci.yml" }, "is turned off on GitHub"],
    ["start_workflow", { workflow: "../x" }, "Must be the file's name"],
    [
      "start_workflow",
      { ...start, inputs: '{"a":1}' },
      "Must be a JSON object",
    ],
    ["rerun_workflow", { run: 902 }, "hasn't finished yet"],
    ["rerun_workflow", { run: 901, onlyFailed: true }, "Nothing failed"],
    ["cancel_workflow", { run: 900 }, "has finished"],
  ] as const) {
    expect(await errorOf(name, input)).toContain(reason);
  }
});

test("an App that may only read shows every change, and says which permission it lacks", async () => {
  const changing = github.tools.filter(({ effect }) => effect !== "read");
  expect(GITHUB_CHANGES.map(([name]) => `github_${name}`).toSorted()).toEqual(
    changing.map(({ name }) => name).toSorted(),
  );
  const onlyReads = createApp(
    Object.fromEntries(
      Object.keys(PERMISSIONS)
        .filter((name) => name !== "workflows")
        .map((name) => [name, "read"]),
    ),
  );
  for (const [name, input, permission] of GITHUB_CHANGES) {
    await previewOf(name, input, onlyReads);
    await expect(change(name, input, onlyReads)).rejects.toMatchObject({
      code: "unauthorized",
      message: expect.stringContaining(
        `The GitHub App is missing a permission: ${permission} (write)`,
      ),
    });
    expect(fake.made).toEqual([]);
  }
});

test("nothing changes in an archived repo, or in one that isn't on", async () => {
  for (const [name, input] of GITHUB_CHANGES) {
    expect(await errorOf(name, { ...input, repo: HIDDEN_REPO })).toBe(
      `not_allowed: ${HIDDEN_REPO} isn't switched on for Agent Tools. The owner does that on the Connectors page, under GitHub.`,
    );
  }
  repoData.archived = true;
  try {
    for (const [name, input] of GITHUB_CHANGES) {
      expect(await errorOf(name, input)).toBe(
        `invalid_input: ${REPO} is archived, so nothing in it can change.`,
      );
    }
  } finally {
    repoData.archived = false;
  }
});

test("every change shows what it would do", () => {
  const changes = github.tools.filter(({ effect }) => effect !== "read");
  expect(changes).toHaveLength(18);
  for (const { name, hasPreview } of changes) {
    expect([name, hasPreview]).toEqual([name, true]);
  }
});

test("a file goes onto the default branch only by the tool that's named after it", async () => {
  const file = { path: "notes/a.md", content: "A", message: "Add a" };
  // GitHub still takes the name that it had before.
  for (const branch of ["main", "master"]) {
    expect(await errorOf("write_file", { ...file, branch })).toBe(
      `invalid_input: main is the default branch of ${REPO}. Use another one and a pull request, or github_write_file_to_default_branch.`,
    );
  }
  expect(await errorOf("write_file", file)).toContain("branch");
  expect(await errorOf(ON_MAIN, { ...file, branch: "feature/x" })).toContain(
    "branch",
  );

  const written = async (name: string, input: object) =>
    (await change(name, input)).made.map(({ body }) => Object(body).branch);
  expect(await written("write_file", { ...file, branch: "feature/x" })).toEqual(
    ["feature/x"],
  );
  expect(await written(ON_MAIN, file)).toEqual(["main"]);
});

test("a change is sent once, and a lost answer isn't taken for a no", async () => {
  const input = { branch: "a", confirm: true };
  const sent = () =>
    fake.asked.filter((path) => path.endsWith("/git/refs")).length;
  const already = sent();
  // Only the change itself fails, not the looks before it.
  fake.failChange();
  await expect(run("create_branch", input, working)).rejects.toMatchObject({
    code: "upstream",
    message:
      "GitHub returned 502. The change may have been saved, so check before trying again.",
  });
  expect(sent() - already).toBe(1);
});
