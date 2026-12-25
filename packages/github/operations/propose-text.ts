import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { GithubClient } from "../client";
import { parseRepo, pathOf, type Repo } from "../refs";
import { findSha } from "./file";
import { type Head, type TextToSave, unlessLimited } from "./save-text";

/** A token that can change the files of this one repo and open a pull request there. */
export const toProposeIn = (repoId: number) => ({
  repository_ids: [repoId],
  permissions: { contents: "write", pull_requests: "write" },
});

/** How often it's put right when somebody keeps changing it. */
const TRIES = 3;

const endSchema = z.object({
  ref: z.string(),
  sha: z.string(),
  /** Null once a fork is deleted. */
  repo: z.object({ id: z.int() }).nullable(),
});

const pullSchema = z.object({
  number: z.int(),
  html_url: z.url(),
  title: z.string(),
  body: z.string().nullable(),
  state: z.string(),
  merged_at: z.string().nullable(),
  merge_commit_sha: z.string().nullable(),
  head: endSchema,
  base: endSchema,
});

type Pull = z.output<typeof pullSchema>;

/** Every pull request from this branch of the repo itself into its main branch, also when a fork has a branch with that name. */
export async function listPullsFrom(
  client: GithubClient,
  repo: Repo,
  branch: string,
  base: string,
): Promise<Pull[]> {
  const query = new URLSearchParams({
    ...{ head: `${repo.owner}:${branch}`, state: "all", per_page: "100" },
  });
  const found = await client.get({
    path: `${pathOf(repo)}/pulls?${query}`,
    what: `pull requests from ${branch}`,
    response: z.array(pullSchema),
  });
  return found.filter(
    (pull) =>
      pull.head.ref === branch &&
      pull.head.repo?.id === pull.base.repo?.id &&
      pull.base.ref === base,
  );
}

const commitSchema = z.object({
  message: z.string(),
  tree: z.object({ sha: z.string() }),
  parents: z.array(z.object({ sha: z.string() })),
});

const shaSchema = z.object({ sha: z.string() });

/** GitHub may end a line in its own way. */
const isSame = (one: string | null, other: string) =>
  one?.replaceAll("\r\n", "\n").trim() === other.trim();

export interface TextToPropose extends TextToSave {
  /** Only for this one text, so a second try finds what the first one made. */
  readonly branch: string;
  /** What the pull request says about its one commit. It has the same title. */
  readonly about: (commit: string) => string;
}

/**
 * For a repo that takes no commits on its main branch: one commit on a branch
 * of its own, and a pull request for it. Returns that one's address.
 *
 * Whoever can write in the repo can write on that branch too, and be faster
 * with a pull request of their own. So this doesn't go by what it did, but by
 * what's there afterwards: one commit right after the main branch, with this
 * file, this text and these words, and nothing else. The ID of a commit's tree
 * stands for everything that's in it. What's there and isn't like that is put
 * right. Later on, only the text of the pull request says which commit it was.
 *
 * Undefined when the main branch isn't where it was any more.
 */
export async function proposeText(
  client: GithubClient,
  { repo: repoName, branch: base, commit: onto }: Head,
  { branch, about, path, text, title, more }: TextToPropose,
): Promise<string | undefined> {
  const repo = parseRepo(repoName);
  const what = `pull request for ${path} in ${repoName}`;
  const message = [title, more].filter(Boolean).join("\n\n");
  const git = `${pathOf(repo)}/git`;
  const readCommit = (sha: string) =>
    client.get({ path: `${git}/commits/${sha}`, what, response: commitSchema });

  const { tree: around } = await readCommit(onto);
  const file = {
    ...{ path, mode: "100644", type: "blob" },
    // Without an ID, the file isn't in the new tree.
    ...(text === undefined ? { sha: null } : { content: text }),
  };
  const { sha: tree } = await client.change({
    ...{ method: "POST", path: `${git}/trees`, what, response: shaSchema },
    body: { base_tree: around.sha, tree: [file] },
  });

  async function isAsApproved({ head, ...pull }: Pull): Promise<boolean> {
    if (!isSame(pull.title, title) || !isSame(pull.body, about(head.sha))) {
      return false;
    }
    const commit = await readCommit(head.sha);
    const [parent, ...others] = commit.parents;
    return (
      isSame(commit.message, message) &&
      commit.tree.sha === tree &&
      parent?.sha === onto &&
      others.length === 0
    );
  }

  /** The commit is there before its branch is, so nobody ever finds a branch without it. */
  async function makeIt(open: Pull | undefined): Promise<void> {
    const { sha } = await client.change({
      ...{ method: "POST", path: `${git}/commits`, what, response: shaSchema },
      body: { message, tree, parents: [onto] },
    });
    const ref = `heads/${branch}`;
    const isNew = await client
      .change({
        ...{
          method: "POST",
          path: `${git}/refs`,
          what,
          response: z.object({}),
        },
        body: { ref: `refs/${ref}`, sha },
      })
      .catch(unlessLimited);
    if (!isNew) {
      await client.change({
        ...{ method: "PATCH", path: `${git}/refs/${ref}`, what },
        body: { sha, force: true },
      });
    }
    const pulls = `${pathOf(repo)}/pulls`;
    const words = { title, body: about(sha) };
    await client.change(
      open
        ? {
            method: "PATCH",
            path: `${pulls}/${open.number}`,
            what,
            body: words,
          }
        : {
            ...{ method: "POST", path: pulls, what },
            body: { ...words, head: branch, base },
          },
    );
  }

  let why: unknown;
  for (let left = TRIES; ; left--) {
    const pulls = await listPullsFrom(client, repo, branch, base);
    // After the list: whatever was merged before that has moved the branch.
    if ((await findSha(client, repo, undefined)) !== onto) return undefined;
    // One that was closed says nothing about this time.
    const open = pulls.find(({ state }) => state === "open");
    if (open && (await isAsApproved(open))) return open.html_url;
    if (left === 0) break;
    await makeIt(open).catch((error) => {
      unlessLimited(error);
      why = error;
    });
  }
  throw why ?? new ToolError("upstream", `Others keep changing the ${what}.`);
}
