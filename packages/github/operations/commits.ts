import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { GithubClient } from "../client";
import { nameOf, pathOf, type Repo } from "../refs";
import { cut } from "../text";
import { accountSchema, loginOf } from "./author";
import { changedFileSchema, toChangedFile } from "./changed-files";
import { takeItems } from "./pages";

const signatureSchema = z.object({
  name: z.string().nullish(),
  date: z.string().nullish(),
});

const commitSchema = z.object({
  sha: z.string(),
  html_url: z.url(),
  /** Null when GitHub knows no account with that email address. */
  author: accountSchema,
  commit: z.object({
    message: z.string(),
    author: signatureSchema.nullable(),
    committer: signatureSchema.nullable(),
  }),
});

const toCommit = ({
  sha,
  html_url,
  author,
  commit,
}: z.output<typeof commitSchema>) => ({
  sha,
  author: author ?? commit.author?.name ?? null,
  committedAt: commit.committer?.date ?? null,
  url: html_url,
});

interface Filters {
  ref?: string | undefined;
  path?: string | undefined;
  author?: string | undefined;
  since?: string | undefined;
  limit: number;
}

export async function listCommits(
  client: GithubClient,
  repo: Repo,
  { ref, path, author, since, limit }: Filters,
) {
  const filters = new URLSearchParams({
    ...(ref && { sha: ref }),
    ...(path && { path }),
    ...(author && { author: loginOf(author) }),
    ...(since && { since: new Date(since).toISOString() }),
  });
  const { items, hasMore } = await takeItems(limit, (page) => {
    const query = new URLSearchParams([...filters, ...Object.entries(page)]);
    return client.get({
      path: `${pathOf(repo)}/commits?${query}`,
      what: `commits${ref ? ` on ${ref}` : ""} in ${nameOf(repo)}`,
      response: z.array(commitSchema),
    });
  });
  return {
    commits: items.map((item) => ({
      ...toCommit(item),
      message: item.commit.message.split("\n")[0] ?? "",
    })),
    hasMore,
  };
}

const MAX_MESSAGE = 20_000;
/** For all files together. */
const MAX_PATCHES = 100_000;
/** GitHub puts this many on a page. */
const MAX_FILES = 300;

const detailSchema = commitSchema.extend({
  parents: z.array(z.object({ sha: z.string() })),
  stats: z.object({ additions: z.int(), deletions: z.int() }).optional(),
  files: z.array(changedFileSchema).default([]),
});

export async function getCommit(client: GithubClient, repo: Repo, ref: string) {
  const found = await client.get({
    path: `${pathOf(repo)}/commits/${pathPart(ref)}`,
    what: `commit ${ref} in ${nameOf(repo)}`,
    response: detailSchema,
  });
  const { text, isTruncated } = cut(found.commit.message, MAX_MESSAGE);
  let left = MAX_PATCHES;
  const files = found.files.map((file) => {
    // As long as there's room, a later small file still shows.
    const isShown = file.patch !== undefined && file.patch.length <= left;
    if (isShown) left -= file.patch?.length ?? 0;
    return {
      ...toChangedFile(file),
      /** Null when it's left out: read the file itself instead. */
      patch: isShown ? file.patch : null,
    };
  });
  return {
    ...toCommit(found),
    ...{ message: text, messageTruncated: isTruncated },
    parents: found.parents.map(({ sha }) => sha),
    additions: found.stats?.additions ?? null,
    deletions: found.stats?.deletions ?? null,
    files,
    hasMoreFiles: found.files.length >= MAX_FILES,
  };
}
