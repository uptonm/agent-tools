import { count, type Plan, pathPart, refuse } from "@agent-tools/internal";
import { z } from "zod";
import type { GithubClient } from "../../client";
import { type ItemRef, nameOf, pathOf, type Repo } from "../../refs";
import { compareNames, quote } from "./describe";
import { openRepo } from "./open-repo";

const branchSchema = z.object({ ref: z.string(), sha: z.string() });

const prSchema = z.object({
  number: z.int(),
  title: z.string(),
  body: z.string().nullable(),
  state: z.string(),
  draft: z.boolean().default(false),
  merged: z.boolean().default(false),
  /** Null while GitHub is still working it out. */
  mergeable: z.boolean().nullish(),
  mergeable_state: z.string().default("unknown"),
  head: branchSchema,
  base: branchSchema,
  commits: z.int().default(0),
  changed_files: z.int().default(0),
  additions: z.int().default(0),
  deletions: z.int().default(0),
  html_url: z.url(),
});
type Pr = z.output<typeof prSchema>;

const showPr = (pr: Pr) => ({
  number: pr.number,
  title: pr.title,
  state: pr.merged ? "merged" : pr.state,
  isDraft: pr.draft,
  head: pr.head.ref,
  base: pr.base.ref,
  headSha: pr.head.sha,
  url: pr.html_url,
});

const sizeOf = (pr: Pr) =>
  `${count(pr.commits, "commit")}, ${count(pr.changed_files, "file")}, +${pr.additions} −${pr.deletions}`;

async function openPr(client: GithubClient, { repo, number }: ItemRef) {
  const path = `${pathOf(repo)}/pulls/${number}`;
  const what = `pull request ${nameOf(repo)}#${number}`;
  const { label, defaultBranch } = await openRepo(client, repo);
  const pr = await client.get({ path, what, response: prSchema });
  return {
    ...{ pr, path, what, defaultBranch },
    label: `pull request #${number} "${pr.title}" from ${pr.head.ref} into ${pr.base.ref} in ${label}`,
  };
}

const compareSchema = z.object({
  ahead_by: z.int(),
  files: z.array(z.object({ filename: z.string() })).default([]),
});

export interface NewPr {
  title: string;
  head: string;
  base?: string | undefined;
  body?: string | undefined;
  draft: boolean;
}

export async function planPr(
  client: GithubClient,
  repo: Repo,
  { title, head, base: asked, body, draft }: NewPr,
): Promise<Plan> {
  const { label, defaultBranch } = await openRepo(client, repo);
  const base = asked ?? defaultBranch;
  const { ahead_by, files } = await client.get({
    path: `${pathOf(repo)}/compare/${pathPart(base)}...${pathPart(head)}?per_page=1`,
    what: `branch ${head} or ${base} in ${nameOf(repo)}`,
    response: compareSchema,
  });
  if (ahead_by === 0) {
    throw refuse(`${head} has no commit that isn't in ${base} already.`);
  }
  return {
    description: `This opens a ${draft ? "draft " : ""}pull request in ${label}, from ${head} into ${base}: "${title}". It has ${count(ahead_by, "commit")} and changes ${count(files.length, "file")}. GitHub starts the checks for it.`,
    apply: async () =>
      showPr(
        await client.change({
          method: "POST",
          path: `${pathOf(repo)}/pulls`,
          what: `pull requests in ${nameOf(repo)}`,
          body: { title, head, base, body, draft },
          response: prSchema,
        }),
      ),
  };
}

export interface PrChanges {
  title?: string | undefined;
  body?: string | undefined;
  base?: string | undefined;
  state?: "open" | "closed" | undefined;
}

export async function planPrUpdate(
  client: GithubClient,
  ref: ItemRef,
  { title, body, base, state }: PrChanges,
): Promise<Plan> {
  const { pr, label, path, what } = await openPr(client, ref);
  if (pr.merged && (state || base)) {
    throw refuse(`${what} is merged, so only its title and text can change.`);
  }
  const changes = [
    ...compareNames("the title", [pr.title], [title ?? pr.title]),
    ...compareNames("the state", [pr.state], [state ?? pr.state]),
    ...compareNames(
      "the branch it goes into",
      [pr.base.ref],
      [base ?? pr.base.ref],
    ),
    ...(body !== undefined && body !== (pr.body ?? "") ? ["the text"] : []),
  ];
  if (changes.length === 0) throw refuse(`${what} is like that already.`);
  return {
    description: [
      `This changes ${changes.join(", ")} of ${label}.`,
      ...(changes.includes("the text")
        ? [`Its text now, which would be gone:\n${quote(pr.body)}`]
        : []),
    ].join("\n"),
    apply: async () =>
      showPr(
        await client.change({
          method: "PATCH",
          path,
          what,
          body: { title, body, base, state },
          response: prSchema,
        }),
      ),
  };
}

export const VERDICTS = {
  comment: { event: "COMMENT", does: "reviews" },
  request_changes: {
    event: "REQUEST_CHANGES",
    does: "requests changes to, which can keep it from being merged,",
  },
} as const;
export type Verdict = keyof typeof VERDICTS;

/** Never approves: a repo's rules may count that as a person's yes. */
export async function planReview(
  client: GithubClient,
  ref: ItemRef,
  verdict: Verdict,
  body: string,
): Promise<Plan> {
  const { pr, label, path, what } = await openPr(client, ref);
  if (pr.state !== "open") throw refuse(`${what} isn't open.`);
  const { event, does } = VERDICTS[verdict];
  return {
    description: `This ${does} ${label}, as it is at commit ${pr.head.sha}. GitHub mails it to everyone who follows that.`,
    async apply() {
      const { id, html_url } = await client.change({
        method: "POST",
        path: `${path}/reviews`,
        what,
        body: { event, body, commit_id: pr.head.sha },
        response: z.object({ id: z.int(), html_url: z.url() }),
      });
      return { id, url: html_url };
    },
  };
}

/** What GitHub's word for it means. */
const READINESS: Record<string, string> = {
  clean: "All its checks passed.",
  has_hooks: "All its checks passed.",
  unstable: "Some of its checks failed or are still running.",
  blocked: "A rule of the repo blocks it: a check or a review is missing.",
  behind: "Its branch is behind the one it goes into.",
};

export const MERGE_METHODS = ["merge", "squash", "rebase"] as const;

export async function planMerge(
  client: GithubClient,
  ref: ItemRef,
  method: (typeof MERGE_METHODS)[number],
  /** From who merges with no person there: this commit and no other, only into the default branch, under a title of its own and with no text. */
  alone?: { commit: string; title: string },
): Promise<Plan> {
  const { pr, label, path, what, defaultBranch } = await openPr(client, ref);
  if (alone && pr.base.ref !== defaultBranch) {
    throw refuse(`${what} doesn't go into ${defaultBranch}.`);
  }
  if (pr.merged) throw refuse(`${what} is merged already.`);
  if (pr.state !== "open") throw refuse(`${what} is closed.`);
  if (pr.draft) throw refuse(`${what} is a draft.`);
  if (pr.mergeable === false) {
    throw refuse(`${what} has conflicts with ${pr.base.ref}.`);
  }
  const sha = alone?.commit ?? pr.head.sha;
  const words = alone && { commit_title: alone.title, commit_message: "" };
  return {
    description: [
      `This merges ${label}, with the method "${method}". It has ${sizeOf(pr)}, up to commit ${sha}.`,
      READINESS[pr.mergeable_state] ??
        "GitHub didn't say yet whether its checks passed.",
      ...(pr.base.ref === defaultBranch
        ? [
            `${defaultBranch} is the default branch. If merging into it starts a deploy, this goes live.`,
          ]
        : []),
    ].join("\n"),
    async apply() {
      // GitHub refuses when the head is another commit than this one.
      const merged = await client.change({
        method: "PUT",
        path: `${path}/merge`,
        what,
        body: { sha, merge_method: method, ...words },
        response: z.object({ merged: z.boolean(), sha: z.string() }),
      });
      return { ...merged, url: pr.html_url };
    },
  };
}
