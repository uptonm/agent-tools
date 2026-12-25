import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { GithubClient } from "../client";
import { contentsPath, parseRepo } from "../refs";
import { queryError } from "../responses";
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

/** Where the main branch is right now. */
export interface Head {
  /** The repo as owner/name, which can be another one than somebody asked with. */
  readonly repo: string;
  readonly branch: string;
  readonly commit: string;
}

export interface TextToSave {
  readonly path: string;
  /** Undefined takes the file away. */
  readonly text: string | undefined;
  /** The first line of the commit. */
  readonly title: string;
  /** What comes after it. Empty for nothing. */
  readonly more: string;
}

export interface SavedText {
  readonly commit: string;
  /** The ID of what's in the file with this. Null when it's gone. */
  readonly blob: string | null;
  /** What the commit says about who made it, and when. */
  readonly by: string | null;
  readonly at: Date;
}

export async function readHead(
  client: GithubClient,
  repoName: string,
): Promise<Head> {
  const asked = parseRepo(repoName);
  const [{ defaultBranch: branch, nameWithOwner: repo }, commit] =
    await Promise.all([
      getRepo(client, asked),
      findSha(client, asked, undefined),
    ]);
  return { repo, branch, commit };
}

/**
 * Whether a new file can be there at this commit. It can't when anything is in
 * its place, such as a link to another file, and neither when what should be a
 * folder around it is something else. A commit would replace that.
 */
export async function isFree(
  client: GithubClient,
  { repo: repoName, commit }: Head,
  path: string,
): Promise<boolean> {
  const repo = parseRepo(repoName);
  const parts = path.split("/");
  const found = await Promise.all(
    parts.map((_, index) => {
      const at = parts.slice(0, index + 1).join("/");
      return client.find({
        path: `${contentsPath(repo, at)}?ref=${commit}`,
        what: `${at} in ${repoName}`,
        response: z.union([z.array(z.unknown()), z.object({})]),
      });
    }),
  );
  const isThere = found.pop() !== undefined;
  return !isThere && found.every((each) => !each || Array.isArray(each));
}

/**
 * For a change that may have worked, whatever GitHub says about it. Nobody
 * should go by its kinds of errors, so whoever asked looks at what's there.
 * Only at its rate limit is there no use in that.
 */
export function unlessLimited(error: unknown): undefined {
  if (error instanceof ToolError && error.code !== "rate_limited") return;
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
            file: z.object({ oid: z.string() }).nullable(),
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
 * Undefined after any refusal and any unclear answer: the branch is somewhere
 * else by now, a rule of the repo is against it, or it's saved and the answer
 * got lost. What's there says which. This only throws at GitHub's rate limit.
 */
export async function saveText(
  client: GithubClient,
  { repo, branch, commit: expectedHeadOid }: Head,
  { path, text, title, more }: TextToSave,
): Promise<SavedText | undefined> {
  const fileChanges =
    text === undefined
      ? { deletions: [{ path }] }
      : {
          additions: [{ path, contents: Buffer.from(text).toString("base64") }],
        };
  const input = {
    branch: { repositoryNameWithOwner: repo, branchName: branch },
    expectedHeadOid,
    message: { headline: title, ...(more && { body: more }) },
    fileChanges,
  };
  const answer = await client
    .change({
      method: "POST",
      path: "/graphql",
      what: `${path} in ${repo}`,
      body: { query: COMMIT, variables: { input, path } },
      response: committedSchema,
    })
    .catch(unlessLimited);
  const saved = answer?.data?.createCommitOnBranch?.commit;
  if (!saved) {
    const isLimited = ({ type }: { type?: string | undefined }) =>
      type === "RATE_LIMITED";
    if (answer?.errors.some(isLimited))
      throw queryError("RATE_LIMITED", "", {});
    return undefined;
  }
  const { oid, file, author, committedDate: at } = saved;
  return { commit: oid, blob: file?.oid ?? null, by: author?.name ?? null, at };
}
