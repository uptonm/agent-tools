import { createHash } from "node:crypto";
import {
  blobIdOf,
  type FoundInRepo,
  type GithubClient,
  isFree,
} from "@agent-tools/github";
import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { FilePlace } from "../db/repo-texts";
import {
  type ProposalComment,
  reviewComments,
} from "./proposal-github-comments";

export interface ProposalPull extends FilePlace {
  readonly number: number;
  readonly headSha: string;
  readonly baseSha: string;
  readonly branch: string;
  readonly url: string;
}

export interface ProposalText {
  readonly onto: string;
  readonly before: string | undefined;
  readonly text: string;
}

const sha = z.string().regex(/^[0-9a-f]{40}$/);
const oid = z.object({ sha });
const actor = z.object({ login: z.string(), type: z.string() }).nullable();
const end = z.object({
  ref: z.string(),
  sha,
  repo: z.object({ id: z.int() }).nullable(),
});
const pullSchema = z.object({
  number: z.int().positive(),
  node_id: z.string(),
  html_url: z.url(),
  state: z.string(),
  draft: z.boolean(),
  user: actor,
  base: end,
  head: end,
  merged_at: z.string().nullable(),
  merge_commit_sha: sha.nullable(),
  changed_files: z.int(),
  commits: z.int(),
});
const reviewSchema = z.object({
  id: z.int().positive(),
  html_url: z.url(),
  body: z.string().nullable(),
  state: z.string(),
  commit_id: sha.nullable(),
  user: actor,
});
const commitSchema = z.object({
  tree: oid,
  parents: z.array(oid),
  message: z.string(),
});
const fileSchema = z.object({
  sha,
  filename: z.string(),
  status: z.string(),
  patch: z.string().optional(),
});

const title = "Propose a spec change";
const body =
  "Agent Tools opened this as a draft for owner review. Opening a draft does not approve a change.";
export class ProposalChanged extends ToolError {
  constructor() {
    super(
      "not_allowed",
      "The spec or its pull request has changed. Refresh and review the latest version.",
    );
  }
}
const changed = () => new ProposalChanged();
const ready = `mutation Ready($id: ID!) {
  markPullRequestReadyForReview(input: {pullRequestId: $id}) {
    pullRequest { id isDraft headRefOid baseRefOid }
  }
}`;
const readySchema = z.object({
  data: z.object({
    markPullRequestReadyForReview: z.object({
      pullRequest: z.object({
        id: z.string(),
        isDraft: z.literal(false),
        headRefOid: sha,
        baseRefOid: sha,
      }),
    }),
  }),
});

type Head = { repo: string; branch: string; commit: string };
type Pull = z.output<typeof pullSchema>;

/** Only this App on this repo. A lookalike branch in a fork, a different PR
 * from the same branch or a new push must never inherit an owner's answer. */
export function proposalClient(
  client: GithubClient,
  head: Head,
  repo: { owner: string; name: string },
  slug: string,
) {
  const root = `/repos/${pathPart(repo.owner)}/${pathPart(repo.name)}`;
  const pulls = `${root}/pulls`;
  const what = `spec proposal in ${head.repo}`;
  const isOurs = (user: Pull["user"]) =>
    user?.type === "Bot" && user.login === `${slug}[bot]`;
  const fileAt = (path: string, ref: string) =>
    client.find({
      path: `${root}/contents/${path.split("/").map(pathPart).join("/")}?ref=${sha.parse(ref)}`,
      what,
      response: z.object({
        type: z.literal("file"),
        sha,
        content: z.string(),
        encoding: z.string(),
        size: z.int(),
      }),
    });

  async function linked(pull: ProposalPull) {
    const found = await client.get({
      path: `${pulls}/${pull.number}`,
      what,
      response: pullSchema,
    });
    if (
      !isOurs(found.user) ||
      found.number !== pull.number ||
      found.base.repo?.id !== pull.repoId ||
      found.head.repo?.id !== pull.repoId ||
      found.base.ref !== head.branch ||
      found.head.ref !== pull.branch ||
      found.html_url !== pull.url ||
      found.html_url !== `https://github.com/${head.repo}/pull/${pull.number}`
    )
      throw changed();
    return found;
  }

  async function current(pull: ProposalPull, mustBeDraft: boolean) {
    const pr = await linked(pull);
    if (
      pr.state !== "open" ||
      pr.merged_at ||
      (mustBeDraft && !pr.draft) ||
      pr.commits !== 1 ||
      pr.changed_files !== 1 ||
      pr.head.sha !== pull.headSha ||
      pr.base.sha !== pull.baseSha ||
      head.commit !== pull.baseSha
    )
      throw changed();
    return pr;
  }

  async function onlyFile(pull: ProposalPull) {
    // The PR files endpoint follows a moving branch. Bind its patch to
    // the exact one-parent commit that was shown for review.
    const [files, commit] = await Promise.all([
      client.get({
        path: `${pulls}/${pull.number}/files`,
        what,
        response: z.array(fileSchema),
      }),
      client.get({
        path: `${root}/commits/${sha.parse(pull.headSha)}`,
        what,
        response: z.object({
          sha,
          parents: z.array(oid),
          files: z.array(fileSchema),
        }),
      }),
    ]);
    const [file] = files;
    if (
      files.length !== 1 ||
      file?.filename !== pull.path ||
      commit.sha !== pull.headSha ||
      commit.parents.length !== 1 ||
      commit.parents[0]?.sha !== pull.baseSha ||
      commit.files.length !== 1 ||
      commit.files[0]?.filename !== pull.path ||
      commit.files[0].sha !== file.sha ||
      commit.files[0].patch !== file.patch ||
      (file.status !== "modified" && file.status !== "added")
    )
      throw changed();
    return file;
  }

  async function open(
    at: FilePlace,
    branch: string,
    { onto, before, text }: ProposalText,
  ): Promise<ProposalPull> {
    const { repoId, path } = at;
    if (
      onto !== head.commit ||
      before === text ||
      branch === head.branch ||
      !sha.safeParse(onto).success
    )
      throw changed();
    if (
      before === undefined
        ? !(await isFree(client, head, path))
        : (await fileAt(path, onto))?.sha !== blobIdOf(before)
    )
      throw changed();

    const git = `${root}/git`;
    const commitAt = (id: string) =>
      client.get({
        path: `${git}/commits/${id}`,
        what,
        response: commitSchema,
      });
    const query = new URLSearchParams({
      state: "all",
      head: `${repo.owner}:${branch}`,
      per_page: "100",
    });
    const candidates = await client.get({
      path: `${pulls}?${query}`,
      what,
      response: z.array(z.object({ number: z.int().positive(), head: end })),
    });
    const prior = candidates.filter(
      (p) => p.head.repo?.id === repoId && p.head.ref === branch,
    );
    if (prior.length > 1 || candidates.length === 100) throw changed();

    // A tree built from the exact base plus this one file binds all file
    // modes and all other files too. Never reset a branch on a retry.
    const base = await commitAt(onto);
    const tree = await client.change({
      method: "POST",
      path: `${git}/trees`,
      what,
      response: oid,
      body: {
        base_tree: base.tree.sha,
        tree: [{ path, type: "blob", mode: "100644", content: text }],
      },
    });
    const ref = await client.find({
      path: `${git}/ref/heads/${branch.split("/").map(pathPart).join("/")}`,
      what,
      response: z.object({ object: oid }),
    });
    let headSha = ref?.object.sha;
    if (headSha) {
      const commit = await commitAt(headSha);
      if (
        commit.parents.length !== 1 ||
        commit.parents[0]?.sha !== onto ||
        commit.tree.sha !== tree.sha ||
        commit.message !== title
      )
        throw changed();
    } else {
      if (prior.length) throw changed();
      const commit = await client.change({
        method: "POST",
        path: `${git}/commits`,
        what,
        response: oid,
        body: { message: title, tree: tree.sha, parents: [onto] },
      });
      headSha = commit.sha;
      await client.change({
        method: "POST",
        path: `${git}/refs`,
        what,
        body: { ref: `refs/heads/${branch}`, sha: headSha },
      });
    }
    const { number } =
      prior[0] ??
      (await client.change({
        method: "POST",
        path: pulls,
        what,
        response: z.object({ number: z.int().positive() }),
        body: { head: branch, base: head.branch, title, body, draft: true },
      }));
    const pull = {
      repoId,
      path,
      number,
      headSha,
      baseSha: onto,
      branch,
      url: `https://github.com/${head.repo}/pull/${number}`,
    };
    if ((await onlyFile(pull)).sha !== blobIdOf(text)) throw changed();
    await current(pull, true);
    return pull;
  }

  async function markReady(pull: ProposalPull, text: string) {
    if ((await onlyFile(pull)).sha !== blobIdOf(text)) throw changed();
    const pr = await current(pull, false);
    if (!pr.draft) return;
    // GitHub accepts the PR node ID only, without an expected SHA. Check
    // both refs again in the response. This never merges or approves on GitHub.
    const result = await client.change({
      method: "POST",
      path: "/graphql",
      what,
      repo,
      body: { query: ready, variables: { id: pr.node_id } },
      response: readySchema,
    });
    const after = result.data.markPullRequestReadyForReview.pullRequest;
    if (
      after.id !== pr.node_id ||
      after.headRefOid !== pull.headSha ||
      after.baseRefOid !== pull.baseSha
    )
      throw changed();
  }

  async function state(
    pull: ProposalPull,
    isIn: (text: string) => boolean,
  ): Promise<FoundInRepo> {
    const pr = await linked(pull);
    const link = pull.url;
    if (pr.head.sha !== pull.headSha) return { state: "reworded", link };
    if (!pr.merged_at)
      return { state: pr.state === "open" ? "proposed" : "closed", link };
    if (!pr.merge_commit_sha) throw changed();
    const file = await fileAt(pull.path, pr.merge_commit_sha);
    if (file?.encoding === "base64") {
      const bytes = Buffer.from(file.content, "base64");
      const text = bytes.toString("utf8");
      if (
        bytes.length === file.size &&
        blobIdOf(text) === file.sha &&
        isIn(text)
      )
        return { state: "saved" };
    }
    return { state: "reworded", link };
  }

  async function review(
    pull: ProposalPull,
    drafts: readonly ProposalComment[],
    key: string,
    expectedText: string,
  ) {
    const path = `${pulls}/${pull.number}/reviews`;
    const file = await onlyFile(pull);
    if (!file.patch || !key || file.sha !== blobIdOf(expectedText))
      throw changed();
    const comments = reviewComments(pull.path, file.patch, drafts);
    await current(pull, true);
    const digest = createHash("sha256")
      .update(JSON.stringify([key, pull.headSha, comments]))
      .digest("hex");
    const marker = `<!-- agent-tools-spec-review:${digest} -->`;
    const body = `Changes requested in Agent Tools.\n\n${marker}`;
    const receipt = (review: z.output<typeof reviewSchema>) =>
      isOurs(review.user) &&
      review.body?.replaceAll("\r\n", "\n").trim() === body &&
      review.commit_id === pull.headSha &&
      review.state === "COMMENTED" &&
      review.html_url === `${pull.url}#pullrequestreview-${review.id}`
        ? { id: review.id, url: review.html_url }
        : undefined;
    // A successful POST can lose its response before the receipt is saved.
    // Scan all pages, not just the first, before sending the batch once.
    for (let page = 1; ; page++) {
      const reviews = await client.get({
        path: `${path}?per_page=100&page=${page}`,
        what,
        response: z.array(reviewSchema),
      });
      for (const item of reviews) {
        const seen = receipt(item);
        if (seen) return seen;
        // A changed or dismissed review is not permission to send a second one.
        if (isOurs(item.user) && item.body?.includes(marker)) throw changed();
      }
      if (reviews.length < 100) break;
    }
    await current(pull, true);
    const posted = await client.change({
      method: "POST",
      path,
      what,
      response: reviewSchema,
      body: { event: "COMMENT", commit_id: pull.headSha, body, comments },
    });
    const result = receipt(posted);
    if (!result)
      throw new ToolError(
        "upstream",
        "GitHub did not confirm the review. Check the pull request before trying again.",
      );
    return result;
  }
  return { open, ready: markReady, state, review };
}
