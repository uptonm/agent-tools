import { expect, test } from "bun:test";
import { blobIdOf, type GithubClient } from "@agent-tools/github";
import type { ZodType } from "zod";
import { proposalClient } from "../apps/mcp/repo-texts/proposal-github-client";
import { reviewComments } from "../apps/mcp/repo-texts/proposal-github-comments";

const baseSha = "a".repeat(40);
const headSha = "b".repeat(40);
const tree = "c".repeat(40);
const branch = "agent-tools/proposal";
const path = "docs/specs/one.md";
const url = "https://github.com/owner/repo/pull/5";
const pull = { repoId: 7, path, number: 5, branch, url, headSha, baseSha };
const before = "title\nold\n";
const text = "title\nnew\nmore\n";
const patch = "@@ -1,2 +1,3 @@\n title\n-old\n+new\n+more";
const left = { side: "LEFT", start: 2, end: 2, body: "Keep" } as const;
const right = { side: "RIGHT", start: 2, end: 3, body: "Reword" } as const;
const batch = [left, right];
const user = { type: "Bot", login: "agent-tools[bot]" };
const root = "/repos/owner/repo";
const reviewUrl = `${url}#pullrequestreview-13`;
type Request = {
  path: string;
  response?: ZodType;
  method?: string;
  body?: Record<string, unknown>;
};

/** No connection, credentials or network. Validate fixtures against the
 * same schemas the GitHub App client uses for its responses. */
function fixture() {
  const pr = {
    number: 5,
    node_id: "node",
    html_url: url,
    user: { ...user },
    state: "open",
    draft: true,
    head: { ref: branch, sha: headSha, repo: { id: 7 } },
    base: { ref: "main", sha: baseSha, repo: { id: 7 } },
    merged_at: null as string | null,
    merge_commit_sha: null as string | null,
    commits: 1,
    changed_files: 1,
  };
  const file = {
    sha: blobIdOf(text),
    filename: path,
    status: "modified",
    patch,
  };
  const commit = {
    sha: headSha,
    parents: [{ sha: baseSha }],
    files: [{ ...file }],
  };
  const reviews: Record<string, unknown>[] = [];
  const writes: Request[] = [];
  const options = {
    sent: false,
    lost: false,
    moved: false,
    existing: false,
    mergeText: text,
    tree,
  };
  function answer({ path: address, method, body }: Request) {
    const item = address.replace(root, "");
    if (method && method !== "POST") throw Error("Unexpected method");
    if (item === "/pulls/5") return pr;
    if (item === "/pulls/5/files") return [file];
    if (item === `/commits/${headSha}`) return commit;
    if (item.startsWith("/pulls/5/reviews?")) {
      if (options.moved) pr.head.sha = tree;
      const index = item.endsWith("page=1") ? 0 : 100;
      return reviews.slice(index, index + 100);
    }
    if (item === "/pulls/5/reviews" && method) {
      const posted = {
        id: 13,
        html_url: reviewUrl,
        state: "COMMENTED",
        user,
        commit_id: headSha,
        body: body?.body,
      };
      reviews.push(posted);
      if (options.lost) throw Error("Lost response");
      return posted;
    }
    if (item === "/graphql" && method) {
      pr.draft = false;
      return {
        data: {
          markPullRequestReadyForReview: {
            pullRequest: {
              id: "node",
              headRefOid: headSha,
              baseRefOid: baseSha,
              isDraft: false,
            },
          },
        },
      };
    }
    if (item.startsWith(`/contents/${path}?ref=`)) {
      const value = item.endsWith(baseSha) ? before : options.mergeText;
      return {
        type: "file",
        sha: blobIdOf(value),
        encoding: "base64",
        content: Buffer.from(value).toString("base64"),
        size: Buffer.byteLength(value),
      };
    }
    if (item.startsWith("/pulls?")) return options.sent ? [pr] : [];
    if (item === `/git/commits/${baseSha}`)
      return { message: "base", parents: [], tree: { sha: baseSha } };
    if (item === `/git/commits/${headSha}`)
      return {
        message: "Propose a spec change",
        parents: [{ sha: baseSha }],
        tree: { sha: options.tree },
      };
    if (item === "/git/trees" && method) return { sha: tree };
    if (item === `/git/ref/heads/${branch}`)
      return options.existing ? { object: { sha: headSha } } : undefined;
    if (item === "/git/commits" && method) return { sha: headSha };
    if (item === "/git/refs" && method) {
      options.existing = true;
      return;
    }
    if (item === "/pulls" && method) {
      options.sent = true;
      return pr;
    }
    throw Error(`Unexpected request to ${item}`);
  }
  async function request(input: Request) {
    if (input.method) writes.push(input);
    const value = answer(input);
    return value === undefined ? undefined : input.response?.parse(value);
  }
  const api = proposalClient(
    { get: request, find: request, change: request } as unknown as GithubClient,
    { repo: "owner/repo", branch: "main", commit: baseSha },
    { owner: "owner", name: "repo" },
    "agent-tools",
  );
  return {
    api,
    pr,
    file,
    commit,
    writes,
    reviews,
    options,
    send: () => api.review(pull, batch, "batch", text),
  };
}

test("a retry reuses the one verified draft, never force pushes or writes the default branch", async () => {
  const { api, writes, options } = fixture();
  const open = () => api.open(pull, branch, { onto: baseSha, before, text });
  expect(await open()).toEqual(pull);
  expect(await open()).toEqual(pull);
  expect(writes.map((w) => w.path.replace(root, ""))).toEqual([
    "/git/trees",
    "/git/commits",
    "/git/refs",
    "/pulls",
    "/git/trees",
  ]);
  expect(writes[2]?.body).toEqual({
    ref: `refs/heads/${branch}`,
    sha: headSha,
  });
  expect(writes[3]?.body).toMatchObject({
    draft: true,
    head: branch,
    base: "main",
  });
  options.tree = baseSha;
  await expect(open()).rejects.toThrow("changed");
});

test("mark ready only once for exactly the accepted content, no GitHub approval or merge", async () => {
  const { api, writes } = fixture();
  await expect(api.ready(pull, before)).rejects.toThrow("changed");
  await api.ready(pull, text);
  await api.ready(pull, text);
  expect(writes).toHaveLength(1);
  expect(writes[0]?.body?.query).toContain("markPullRequestReadyForReview");
});

test("track only a merge that contains the accepted text at the merge commit", async () => {
  const { api, pr, options } = fixture();
  const state = () => api.state(pull, (s) => s === text);
  expect((await state()).state).toBe("proposed");
  pr.state = "closed";
  expect((await state()).state).toBe("closed");
  pr.merged_at = "2026-01-01";
  pr.merge_commit_sha = tree;
  expect((await state()).state).toBe("saved");
  options.mergeText = before;
  expect((await state()).state).toBe("reworded");
});

test("one COMMENT batch pins deleted and added lines, recovers a lost response beyond page one", async () => {
  const { send, reviews, writes, options } = fixture();
  options.lost = true;
  await expect(send()).rejects.toThrow("Lost response");
  const posted = reviews[0];
  reviews.unshift(
    ...Array.from({ length: 100 }, () => ({
      ...posted,
      id: 22,
      html_url: `${url}#pullrequestreview-22`,
      user: { type: "User", login: "someone" },
    })),
  );
  expect(await send()).toEqual({ id: 13, url: reviewUrl });
  expect(writes).toHaveLength(1);
  expect(writes[0]?.body).toMatchObject({
    event: "COMMENT",
    commit_id: headSha,
    comments: [
      { path, body: "Keep", line: 2, side: "LEFT" },
      {
        path,
        body: "Reword",
        line: 3,
        side: "RIGHT",
        start_line: 2,
        start_side: "RIGHT",
      },
    ],
  });
});

test("an ambiguous App receipt never triggers a duplicate submission", async () => {
  const { send, reviews, writes } = fixture();
  await send();
  reviews[0] = { ...reviews[0], commit_id: tree };
  await expect(send()).rejects.toThrow("changed");
  expect(writes).toHaveLength(1);
});

test("invalid patch ranges, left context, gaps and truncated patches never anchor a comment", () => {
  expect(
    reviewComments(path, patch, [{ ...right, start: 1, end: 1 }]),
  ).toHaveLength(1);
  expect(
    reviewComments(
      path,
      "@@ -0,0 +1 @@\n+first\n\\ No newline at end of file",
      [{ ...right, start: 1, end: 1 }],
    ),
  ).toHaveLength(1);
  for (const bad of [
    { ...left, start: 1 },
    { ...right, end: 4 },
    { ...right, start: 0 },
    { ...right, start: 3, end: 2 },
    { ...right, body: " " },
  ]) {
    expect(() => reviewComments(path, patch, [bad])).toThrow();
  }
  expect(() =>
    reviewComments(path, patch.replace("+1,3", "+1,4"), batch),
  ).toThrow();
  expect(() =>
    reviewComments(path, `${patch}\n@@ -3 +4 @@\n-old\n+more`, [
      { ...right, end: 4 },
    ]),
  ).toThrow();
});

test("refuse unrelated PRs, stale refs, changed text and wrong patches without any posts", async () => {
  for (const tamper of [
    ({ pr }: ReturnType<typeof fixture>) => {
      pr.user.login = "other[bot]";
    },
    ({ pr }: ReturnType<typeof fixture>) => {
      pr.head.repo.id++;
    },
    ({ pr }: ReturnType<typeof fixture>) => {
      pr.base.sha = tree;
    },
    ({ pr }: ReturnType<typeof fixture>) => {
      pr.state = "closed";
    },
    ({ pr }: ReturnType<typeof fixture>) => {
      pr.changed_files++;
    },
    ({ file }: ReturnType<typeof fixture>) => {
      file.filename = "docs/specs/other.md";
    },
    ({ commit }: ReturnType<typeof fixture>) => {
      commit.parents = [];
    },
    ({ file }: ReturnType<typeof fixture>) => {
      file.patch += "+extra";
    },
    ({ options }: ReturnType<typeof fixture>) => {
      options.moved = true;
    },
  ]) {
    const scenario = fixture();
    tamper(scenario);
    await expect(scenario.send()).rejects.toThrow("changed");
    expect(scenario.writes).toHaveLength(0);
  }
  const { api, writes } = fixture();
  await expect(api.review(pull, batch, "batch", before)).rejects.toThrow(
    "changed",
  );
  expect(writes).toHaveLength(0);
});
