import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { REPO } from "./repo";

/**
 * Keeps the files that a pull request shows: in this repo on GitHub, next to
 * the branches but not as one. So they're as private as the code, no list of
 * branches has them, and `git clone` leaves them out.
 */

const FILES = "https://github.com/uptonm/agent-tools/blob";
const PLACE = "refs/pictures/";

/** Pictures of a pull request that was closed longer ago than this are removed. */
const KEPT_FOR = 90 * 24 * 60 * 60 * 1000;

export interface Kept {
  /** Where a file is, for a link or a picture. */
  addressOf: (file: string) => string;
  files: number;
  bytes: number;
}

/** Puts the files of a folder on GitHub. A branch only has its newest ones. */
export async function keepFiles(
  folder: string,
  branch: string,
  commit: string,
): Promise<Kept> {
  const names = (await readdir(folder)).sort();
  const paths = names.map((name) => join(folder, name));
  const hashes = await $`git hash-object -w --no-filters ${paths}`
    .cwd(REPO)
    .quiet()
    .text();
  const list = hashes
    .trim()
    .split("\n")
    .map((hash, index) => `100644 blob ${hash}\t${names[index]}\0`)
    .join("");
  const tree = await $`git mktree -z < ${Buffer.from(list)}`.cwd(REPO).text();
  const message = `Pictures of ${branch} at ${commit}`;
  // Without a parent, so that the last run's files aren't kept with it.
  const made = await $`git commit-tree ${tree.trim()} -m ${message}`
    .cwd(REPO)
    .text();
  const at = made.trim();
  await $`git push --quiet --force origin ${at}:${PLACE}${branch}`.cwd(REPO);
  return {
    addressOf: (file) =>
      `${FILES}/${at}/${file}${file.endsWith(".md") ? "" : "?raw=true"}`,
    files: names.length,
    bytes: paths.reduce((sum, path) => sum + Bun.file(path).size, 0),
  };
}

/** Removes the pictures of pull requests that were closed long ago. Returns their branches. */
export async function removeOld(now = Date.now()): Promise<string[]> {
  const all = await $`git ls-remote origin ${`${PLACE}*`}`.cwd(REPO).text();
  const branches = Array.from(
    all.matchAll(/\trefs\/pictures\/(.+)$/gm),
    ([, branch = ""]) => branch,
  );
  const old: string[] = [];
  for (const branch of branches) {
    const requests: { closedAt: string | null }[] =
      await $`gh pr list --state all --head ${branch} --json closedAt`
        .cwd(REPO)
        .json();
    const isOld = ({ closedAt }: { closedAt: string | null }) =>
      closedAt !== null && now - Date.parse(closedAt) > KEPT_FOR;
    if (requests.length > 0 && requests.every(isOld)) old.push(branch);
  }
  if (old.length > 0) {
    const places = old.map((branch) => PLACE + branch);
    await $`git push --quiet --delete origin ${places}`.cwd(REPO);
  }
  return old;
}
