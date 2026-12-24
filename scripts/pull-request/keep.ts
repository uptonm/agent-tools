import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { ask, GITHUB, git } from "./repo";

/**
 * Keeps the files that a pull request shows: in this repo on GitHub, next to
 * the branches but not as one. So they're as private as the code, no list of
 * branches has them, and `git clone` leaves them out.
 */

const PLACE = "refs/pictures/";

/** Pictures of a pull request that was closed longer ago than this are removed. */
const KEPT_FOR = 90 * 24 * 60 * 60 * 1000;

export interface Kept {
  /** The commit that has them. Undefined when there are none. */
  at?: string;
  files: number;
  bytes: number;
}

/** Where a file is, for a link or a picture. */
export const addressIn = (at: string, file: string) =>
  `${GITHUB}/blob/${at}/${file}${file.endsWith(".md") ? "" : "?raw=true"}`;

/** Makes a commit of a folder's files, but only here. So their addresses are known before they're sent. */
export async function commitFiles(
  folder: string,
  message: string,
): Promise<Kept> {
  const names = (await readdir(folder)).sort();
  if (names.length === 0) return { files: 0, bytes: 0 };
  const paths = names.map((name) => join(folder, name));
  const hashes = await git("hash-object", "-w", "--no-filters", ...paths);
  const list = hashes
    .split("\n")
    .map((hash, index) => `100644 blob ${hash}\t${names[index]}\0`)
    .join("");
  const tree = await ask(["git", "mktree", "-z"], list);
  return {
    // Without a parent, so that the last run's files aren't kept with it.
    at: await git("commit-tree", tree, "-m", message),
    files: names.length,
    bytes: paths.reduce((sum, path) => sum + Bun.file(path).size, 0),
  };
}

/** Puts them on GitHub. A branch only has its newest ones. */
export const sendFiles = (at: string, branch: string) =>
  git("push", "--quiet", "--force", "origin", `${at}:${PLACE}${branch}`);

/** Removes the pictures of pull requests that were closed long ago. Returns their branches. */
export async function removeOld(now = Date.now()): Promise<string[]> {
  const all = await git("ls-remote", "origin", `${PLACE}*`);
  const branches = Array.from(
    all.matchAll(/\trefs\/pictures\/(.+)$/gm),
    ([, branch = ""]) => branch,
  );
  const requests: { headRefName: string; closedAt: string | null }[] =
    JSON.parse(
      await ask([
        ...["gh", "pr", "list", "--state", "all", "--limit", "1000"],
        ...["--json", "headRefName,closedAt"],
      ]),
    );
  const old = branches.filter((branch) => {
    const its = requests.filter(({ headRefName }) => headRefName === branch);
    // Without one, somebody may be about to open it.
    return (
      its.length > 0 &&
      its.every(
        ({ closedAt }) => closedAt && now - Date.parse(closedAt) > KEPT_FOR,
      )
    );
  });
  if (old.length > 0) {
    const places = old.map((branch) => PLACE + branch);
    await git("push", "--quiet", "--delete", "origin", ...places);
  }
  return old;
}
