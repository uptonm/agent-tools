import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { GithubClient } from "../client";
import { contentsPath, parseRepo, pathOf } from "../refs";
import { NoneVisible } from "../repos-on";
import { EmptyRepo } from "../responses";
import { listCommits } from "./commits";
import { findSha, foundSchema, readText } from "./file";
import { repoSchema } from "./get-repo";
import { takeItems } from "./pages";

/**
 * For a copy of one folder in every repo that is switched on. GitHub gives
 * each file and each folder an ID of what's in it, so whoever knows the IDs
 * from last time only reads what changed.
 */

/** GitHub can't say what's new in this list, so all of it is read. */
const MOST_REPOS = 1000;
/** GitHub leaves out what's past this in a list of one folder, and doesn't say so. */
const MOST_LISTED = 1000;

export interface SeenRepo {
  /** Stays the same when the repo gets another name or owner. */
  readonly id: number;
  /** As owner/name. */
  readonly name: string;
  /** Its default branch. */
  readonly branch: string;
  /** The last push to any branch. Null when nobody ever pushed. */
  readonly pushedAt: Date | null;
  readonly isArchived: boolean;
  readonly isPrivate: boolean;
}

const seenSchema = z.object({
  total_count: z.int(),
  repositories: z.array(repoSchema.extend({ id: z.int() })),
});

/** All that are on, or it throws: whatever is missing here counts as gone. */
export async function listAllRepos(client: GithubClient): Promise<SeenRepo[]> {
  let total = 0;
  const { items } = await takeItems(MOST_REPOS, async (page) => {
    const found = await client.get({
      path: `/installation/repositories?${new URLSearchParams(page)}`,
      what: "list of the App's repos",
      response: seenSchema,
    });
    total = found.total_count;
    return found.repositories;
  }).catch((error) => {
    // Then all of them are gone, and that's an answer too.
    if (error instanceof NoneVisible) return { items: [] };
    throw error;
  });
  const repos = new Map(items.map((item) => [item.id, item]));
  if (repos.size !== total) {
    throw new ToolError(
      "upstream",
      total > MOST_REPOS
        ? `The App can see more than ${MOST_REPOS} repos. Pick fewer in its settings on GitHub.`
        : "GitHub's list of repos changed while it was read.",
    );
  }
  const on = [...repos.values()].filter(({ id }) => client.isOn(id));
  return on.map((repo) => ({
    id: repo.id,
    name: repo.full_name,
    branch: repo.default_branch,
    pushedAt: repo.pushed_at === null ? null : new Date(repo.pushed_at),
    isArchived: repo.archived,
    isPrivate: repo.visibility !== "public",
  }));
}

export interface FolderNow {
  /** The newest commit on the default branch. */
  readonly commit: string;
  /** The ID of what's in the folder. Null when there's no such folder. */
  readonly tree: string | null;
}

/** Undefined for a repo without a commit. One that GitHub doesn't show is no such repo: then this throws. */
export async function findFolder(
  client: GithubClient,
  repoName: string,
  folder: string,
): Promise<FolderNow | undefined> {
  const repo = parseRepo(repoName);
  const commit = await findSha(client, repo, undefined).catch((error) => {
    if (error instanceof EmptyRepo) return;
    throw error;
  });
  if (!commit) return undefined;
  // Its ID is in the list of the folder around it.
  const around = folder.split("/").slice(0, -1).join("/");
  const found = await client.find({
    path: `${contentsPath(repo, around || undefined)}?ref=${commit}`,
    what: `folder ${around} in ${repoName}`,
    response: foundSchema,
  });
  const entries = Array.isArray(found) ? found : [];
  const entry = entries.find(({ path }) => path === folder);
  if (!entry && entries.length >= MOST_LISTED) {
    throw new ToolError(
      "upstream",
      `The folder ${around || "at the top"} has too many files to find ${folder} in it.`,
    );
  }
  return { commit, tree: entry?.type === "dir" ? entry.sha : null };
}

/**
 * The same for one file at the top of a repo and one folder next to it, such
 * as `rules.md` and `skills`, so nothing else of the repo is read. `tree` is an
 * ID of what's in the two, `blob` of the file and `folderTree` of the folder.
 */
export async function findFileAndFolder(
  client: GithubClient,
  repoName: string,
  file: string,
  folder: string,
) {
  const repo = parseRepo(repoName);
  const commit = await findSha(client, repo, undefined).catch((error) => {
    if (error instanceof EmptyRepo) return;
    throw error;
  });
  if (!commit) return undefined;
  const found = await client.find({
    path: `${contentsPath(repo, undefined)}?ref=${commit}`,
    what: `top folder in ${repoName}`,
    response: foundSchema,
  });
  const entries = Array.isArray(found) ? found : [];
  const at = (path: string, type: string) =>
    entries.find((entry) => entry.path === path && entry.type === type);
  const one = at(file, "file");
  const around = at(folder, "dir");
  if ((!one || !around) && entries.length >= MOST_LISTED) {
    throw new ToolError(
      "upstream",
      `The top folder of ${repoName} has too many files to find ${file} and ${folder} in it.`,
    );
  }
  return {
    commit,
    tree: one || around ? `${one?.sha ?? ""}:${around?.sha ?? ""}` : null,
    file: one && { path: file, blob: one.sha, bytes: one.size },
    folderTree: around?.sha,
  };
}

export interface FolderFile {
  /** From the top of the repo. */
  readonly path: string;
  /** The ID of what's in it. */
  readonly blob: string;
  readonly bytes: number;
}

const treeSchema = z.object({
  tree: z.array(
    z.object({
      path: z.string(),
      mode: z.string(),
      type: z.string(),
      sha: z.string(),
      size: z.int().optional(),
    }),
  ),
  truncated: z.boolean(),
});

/** Git's mark for a file that only points to another one. */
const LINK_MODE = "120000";

/** Every Markdown file in the folder and the folders in it, by the ID that `findFolder` gave. */
export async function listMarkdown(
  client: GithubClient,
  repoName: string,
  folder: string,
  tree: string,
): Promise<FolderFile[]> {
  const found = await client.get({
    path: `${pathOf(parseRepo(repoName))}/git/trees/${tree}?recursive=1`,
    what: `files in ${folder} of ${repoName}`,
    response: treeSchema,
  });
  if (found.truncated) {
    throw new ToolError(
      "upstream",
      `${folder} has more files than GitHub lists at once.`,
    );
  }
  return found.tree
    .filter(
      ({ type, mode, path }) =>
        type === "blob" && mode !== LINK_MODE && /\.md$/i.test(path),
    )
    .map(({ path, sha, size }) => ({
      path: `${folder}/${path}`,
      blob: sha,
      bytes: size ?? 0,
    }));
}

/** By the file's ID, so it's never a newer text than the list had. Undefined for what isn't text. */
export async function readBlob(
  client: GithubClient,
  repoName: string,
  { path, blob }: Pick<FolderFile, "path" | "blob">,
): Promise<string | undefined> {
  return readText(
    await client.get({
      path: `${pathOf(parseRepo(repoName))}/git/blobs/${blob}`,
      what: `file ${path} in ${repoName}`,
      response: z.object({
        content: z.string(),
        encoding: z.string(),
        size: z.int(),
      }),
    }),
  );
}

export interface LastChange {
  /** Who GitHub says made it: a login, or the name in the commit. */
  readonly by: string | null;
  readonly at: Date | null;
  readonly commit: string;
}

/** The last commit up to this one that changed the file, or removed it. */
export async function findLastChange(
  client: GithubClient,
  repoName: string,
  path: string,
  commit: string,
): Promise<LastChange | undefined> {
  const [last] = await listFileChanges(client, repoName, path, commit, 1);
  return last;
}

/** Commits for one file, up to the same commit as the reader's copy. */
export async function listFileChanges(
  client: GithubClient,
  repoName: string,
  path: string,
  commit: string,
  limit: number,
) {
  const repo = parseRepo(repoName);
  const { commits } = await listCommits(client, repo, {
    ref: commit,
    path,
    limit,
  });
  return commits.map(({ author, committedAt, sha, message }) => {
    const at = committedAt === null ? null : new Date(committedAt);
    return {
      by: author,
      at: at && Number.isFinite(at.getTime()) ? at : null,
      commit: sha,
      message,
    };
  });
}
