import { z } from "zod";
import type { GithubClient } from "../client";
import { type ItemRef, nameOf, pathOf } from "../refs";
import { readUpTo } from "../text";

const MAX_PATCH_BYTES = 262_144;
const FILES_PER_PAGE = 100;
const MAX_FILE_PAGES = 10;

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

export async function getPrFiles(client: GithubClient, ref: ItemRef) {
  const files: string[] = [];
  for (let page = 1; page <= MAX_FILE_PAGES; page++) {
    const found = await client.get({
      path: `${pathOfPr(ref)}/files?per_page=${FILES_PER_PAGE}&page=${page}`,
      what: describe(ref),
      response: z.array(z.object({ filename: z.string() })),
    });
    files.push(...found.map(({ filename }) => filename));
    if (found.length < FILES_PER_PAGE) return { files, truncated: false };
  }
  return { files, truncated: true };
}
