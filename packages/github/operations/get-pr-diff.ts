import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { GithubClient } from "../client";
import { type ItemRef, nameOf, pathOf } from "../refs";
import { cut, readUpTo } from "../text";
import { changedFileSchema, toChangedFile } from "./changed-files";
import { takeItems } from "./pages";

const MAX_PATCH_BYTES = 262_144;
/** GitHub lists no more of them. */
const MAX_FILES = 3000;

const pathOfPr = ({ repo, number }: ItemRef) =>
  `${pathOf(repo)}/pulls/${number}`;
const describe = ({ repo, number }: ItemRef) =>
  `diff of ${nameOf(repo)}#${number}`;

export async function getPrPatch(client: GithubClient, ref: ItemRef) {
  const body = await client.getBody(
    pathOfPr(ref),
    describe(ref),
    "application/vnd.github.diff",
  );
  const { text, isTruncated } = await readUpTo(body, MAX_PATCH_BYTES);
  return { patch: text, truncated: isTruncated };
}

const listFiles = (client: GithubClient, ref: ItemRef, limit: number) =>
  takeItems(limit, (page) =>
    client.get({
      path: `${pathOfPr(ref)}/files?${new URLSearchParams(page)}`,
      what: describe(ref),
      response: z.array(changedFileSchema),
    }),
  );

/** How each file changed, without the changes. */
export async function listPrFiles(
  client: GithubClient,
  ref: ItemRef,
  limit: number,
) {
  const { items, hasMore } = await listFiles(client, ref, limit);
  return { files: items.map(toChangedFile), hasMore };
}

/** For a pull request whose whole patch is too long. */
export async function getFilePatch(
  client: GithubClient,
  ref: ItemRef,
  path: string,
) {
  const { items } = await listFiles(client, ref, MAX_FILES);
  const file = items.find(({ filename }) => filename === path);
  if (!file) {
    throw new ToolError(
      "not_found",
      `${nameOf(ref.repo)}#${ref.number} doesn't change ${path}. github_list_pr_files shows what it changes.`,
    );
  }
  if (file.patch === undefined) {
    throw new ToolError(
      "upstream",
      `GitHub shows no patch for ${path}: it isn't text, it only moved, or its change is too large. github_get_file reads the file itself.`,
    );
  }
  const { text, isTruncated } = cut(file.patch, MAX_PATCH_BYTES);
  return { patch: text, truncated: isTruncated };
}

export async function getPrFiles(client: GithubClient, ref: ItemRef) {
  const { items, hasMore } = await listFiles(client, ref, MAX_FILES);
  return { files: items.map(({ filename }) => filename), truncated: hasMore };
}
