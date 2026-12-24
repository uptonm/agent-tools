import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { GithubClient } from "../client";
import { parseRepo, pathOf } from "../refs";
import { CHECK_FIRST, queryError } from "../responses";
import { findSha } from "./file";
import { getRepo } from "./get-repo";

/**
 * For the site itself, to save a text once the owner said yes. No tool offers
 * this, so an agent can only get there through the owner's answer.
 */

/** A token that can change the files of this one repo, and do nothing else. */
export const toSaveIn = (repoId: number) => ({
  repository_ids: [repoId],
  permissions: { contents: "write" },
});

/** One that can also open a pull request there. */
export const toProposeIn = (repoId: number) => ({
  repository_ids: [repoId],
  permissions: { contents: "write", pull_requests: "write" },
});

/** Where the main branch is right now. */
export interface Head {
  readonly branch: string;
  readonly commit: string;
}

export interface TextToSave {
  readonly path: string;
  readonly text: string;
  /** The first line of the commit. */
  readonly title: string;
  /** What comes after it. Empty for nothing. */
  readonly more: string;
}

export interface SavedText {
  readonly commit: string;
  /** The ID of what's in the file with this. */
  readonly blob: string;
  /** What the commit says about who made it, and when. */
  readonly by: string | null;
  readonly at: Date;
}

export async function readHead(
  client: GithubClient,
  repoName: string,
): Promise<Head> {
  const repo = parseRepo(repoName);
  const [{ defaultBranch: branch }, commit] = await Promise.all([
    getRepo(client, repo),
    findSha(client, repo, undefined),
  ]);
  return { branch, commit };
}

/** Undefined when GitHub says that it didn't do it. After any other error, it may be done. */
function ifRefused(error: unknown): undefined {
  if (error instanceof ToolError && error.code === "invalid_input") return;
  throw error;
}

const COMMIT = `mutation SaveText($input: CreateCommitOnBranchInput!, $path: String!) {
  createCommitOnBranch(input: $input) {
    commit { oid committedDate author { name } file(path: $path) { oid } }
  }
}`;

const committedSchema = z.object({
  data: z
    .object({
      createCommitOnBranch: z
        .object({
          commit: z.object({
            oid: z.string(),
            committedDate: z.coerce.date(),
            author: z.object({ name: z.string().nullable() }).nullable(),
            file: z.object({ oid: z.string() }),
          }),
        })
        .nullish(),
    })
    .nullish(),
  errors: z.array(z.object({ type: z.string().optional() })).default([]),
});

/**
 * Makes one commit, right after the one in `head` or not at all. So a try that
 * hangs on its way does nothing once somebody else was faster, however late it
 * arrives, and also when the file is back to what it was.
 *
 * Undefined when GitHub refuses it: the branch is somewhere else by now, or a
 * rule of the repo is against it. It doesn't say which in a way to rely on.
 * When this throws, the text may be saved.
 */
export async function saveText(
  client: GithubClient,
  repoName: string,
  { branch, commit: expectedHeadOid }: Head,
  { path, text, title, more }: TextToSave,
): Promise<SavedText | undefined> {
  const contents = Buffer.from(text).toString("base64");
  const input = {
    branch: { repositoryNameWithOwner: repoName, branchName: branch },
    expectedHeadOid,
    message: { headline: title, ...(more && { body: more }) },
    fileChanges: { additions: [{ path, contents }] },
  };
  const what = `${path} in ${repoName}`;
  const { data, errors } = await client.change({
    method: "POST",
    path: "/graphql",
    what,
    body: { query: COMMIT, variables: { input, path } },
    response: committedSchema,
  });
  const saved = data?.createCommitOnBranch?.commit;
  if (saved) {
    const { oid, file, author, committedDate: at } = saved;
    return { commit: oid, blob: file.oid, by: author?.name ?? null, at };
  }
  const [error] = errors;
  if (error?.type === "RATE_LIMITED") throw queryError(error.type, what, {});
  // Without a kind, something broke on the way, maybe after it was done.
  if (error?.type) return undefined;
  throw new ToolError(
    "upstream",
    `GitHub didn't say whether it saved ${what}.${CHECK_FIRST}`,
  );
}

const pullSchema = z.object({ html_url: z.url() });

export interface TextToPropose extends TextToSave {
  /** Only for this one text, so a second try finds what the first one made. Nobody else may know it before: what's there already is taken for ours. */
  readonly branch: string;
  /** Of the pull request, which has the same title as its commit. */
  readonly about: string;
}

/**
 * For a repo that takes no commits on its main branch: one commit on a branch
 * of its own, and a pull request for it. Returns that one's address, also when
 * it was there already. From then on, whoever can write in the repo can add to
 * that branch, and GitHub shows it there.
 */
export async function proposeText(
  client: GithubClient,
  repoName: string,
  { branch: base, commit }: Head,
  { branch, about, ...text }: TextToPropose,
): Promise<string> {
  const repo = parseRepo(repoName);
  const what = `pull request for ${text.path} in ${repoName}`;
  const head = `${repo.owner}:${branch}`;
  // Also one that was merged or closed: the owner has dealt with that.
  const find = async () => {
    const query = new URLSearchParams({ head, state: "all", per_page: "1" });
    const [found] = await client.get({
      path: `${pathOf(repo)}/pulls?${query}`,
      what,
      response: z.array(pullSchema),
    });
    return found?.html_url;
  };
  const there = await find();
  if (there) return there;

  const refs = `${pathOf(repo)}/git/refs`;
  const change = {
    what: `branch ${branch} in ${repoName}`,
    response: z.object({}),
  };
  const isNew = await client
    .change({
      ...{ ...change, method: "POST", path: refs },
      body: { ref: `refs/heads/${branch}`, sha: commit },
    })
    .catch(ifRefused);
  if (!isNew) {
    // An earlier try got this far. Nobody else has anything on it.
    await client.change({
      ...{ ...change, method: "PATCH", path: `${refs}/heads/${branch}` },
      body: { sha: commit, force: true },
    });
  }
  if (!(await saveText(client, repoName, { branch, commit }, text))) {
    throw new ToolError("upstream", `${repoName} didn't take a commit.`);
  }
  const opened = await client
    .change({
      method: "POST",
      path: `${pathOf(repo)}/pulls`,
      what,
      body: { title: text.title, body: about, head: branch, base },
      response: pullSchema,
    })
    .catch(ifRefused);
  // Refused when another try was faster.
  const address = opened?.html_url ?? (await find());
  if (address) return address;
  throw new ToolError("upstream", `GitHub didn't open a ${what}.`);
}

const PAGE = 100;
/** Of one file. */
const MOST_COMMITS = 1000;

export interface CommitLine {
  readonly path: string;
  readonly since: Date;
  readonly line: string;
  /** The last commit to look at. Left out, it's the newest one on the main branch. */
  readonly upTo?: string;
}

/** Whether a commit changed this file since then and has this line in its message. Throws when there are too many to tell. */
export async function hasCommitWith(
  client: GithubClient,
  repoName: string,
  { path, since, line, upTo }: CommitLine,
): Promise<boolean> {
  for (let page = 1; page <= MOST_COMMITS / PAGE; page++) {
    const query = new URLSearchParams({
      ...{ path, since: since.toISOString() },
      ...{ per_page: `${PAGE}`, page: `${page}` },
      ...(upTo && { sha: upTo }),
    });
    const commits = await client.get({
      path: `${pathOf(parseRepo(repoName))}/commits?${query}`,
      what: `commits in ${repoName}`,
      response: z.array(
        z.object({ commit: z.object({ message: z.string() }) }),
      ),
    });
    const isThere = commits.some(({ commit }) =>
      commit.message.split(/\r?\n/).includes(line),
    );
    if (isThere) return true;
    if (commits.length < PAGE) return false;
  }
  throw new ToolError(
    "upstream",
    `${path} in ${repoName} has too many commits to look through.`,
  );
}
