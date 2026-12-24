import {
  mkdir,
  mkdtemp,
  readdir,
  rename,
  rm,
  stat,
  utimes,
} from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { failedWith, runLogged } from "./processes";
import { git, REPO } from "./repo";

/** The two versions that a pull request is about, and a folder of its own for each. */

/** On the disk, because on some machines /tmp is in memory. */
export const CACHE = join(homedir(), ".cache/agent-tools-pull-requests");

/** Keeps a folder for another day. */
export async function keepLonger(folder: string): Promise<void> {
  const now = new Date();
  await utimes(folder, now, now);
}

/** A folder for one run of the command. Several can run at the same time. */
export async function newWork(): Promise<string> {
  await mkdir(CACHE, { recursive: true });
  // A run that failed stays for a day, so that somebody can read its logs. So do pictures, for the next run.
  for (const name of await readdir(CACHE)) {
    const folder = join(CACHE, name);
    // Another run may do the same right now.
    const changed = await stat(folder).catch(() => undefined);
    const isOld = changed && Date.now() - changed.mtimeMs > 86_400_000;
    if (/^(run|shown)-/.test(name) && isOld) {
      await rm(folder, { recursive: true, force: true });
    }
  }
  return mkdtemp(join(CACHE, "run-"));
}

export interface Versions {
  /** The branch that the change goes into, such as `main`. */
  base: string;
  /** The commit there that the branch started from. */
  before: string;
  after: string;
}

/** The commit that's checked out. Throws when something isn't committed, because then the pull request would show something else. */
export async function findHead(): Promise<{ commit: string; branch: string }> {
  if (await git("status", "--porcelain")) {
    throw new Error("Commit everything first. The proof is about a commit.");
  }
  const branch = await git("branch", "--show-current");
  if (!branch) throw new Error("Switch to the branch first.");
  return { commit: await git("rev-parse", "HEAD"), branch };
}

/** Where `after` left its base. That's not one of GitHub's branches any more when it's merged: `mergedAs` says what it became. */
export async function findVersions(
  base: string,
  after: string,
  mergedAs?: string,
): Promise<Versions> {
  await git("fetch", "--quiet", "origin");
  const start = mergedAs ? `${mergedAs}^` : `origin/${base}`;
  const before = await git("merge-base", start, after);
  if (before === after) throw new Error(`${base} has all of this already.`);
  return { base, before, after };
}

/** What's in a commit. After a squash, the one on main often has the same as the branch had, and what's known about it still counts. */
export const contentOf = (commit: string) =>
  git("rev-parse", `${commit}^{tree}`);

/** Has the builds in a folder skip the types. `bun run check` looks at them, and here they'd only take time and memory. */
export async function skipTypes(folder: string) {
  const app = join(folder, "apps/mcp");
  await rename(join(app, "next.config.ts"), join(app, "app.config.ts"));
  await Bun.write(
    join(app, "next.config.ts"),
    `import config from "./app.config";
export default { ...config, typescript: { ignoreBuildErrors: true } };
`,
  );
}

/** Puts a commit into a folder as it is, with everything it needs to be built. What was there is gone. */
export async function checkOut(commit: string, folder: string): Promise<void> {
  await rm(folder, { recursive: true, force: true });
  await mkdir(folder, { recursive: true });
  const log = `${folder}.checkout.log`;
  const script =
    'git archive "$0" | tar x -C "$1" && cd "$1" && bun install --frozen-lockfile';
  const code = await runLogged(["sh", "-c", script, commit, folder], {
    ...{ log, cwd: REPO },
  });
  if (code !== 0) throw await failedWith(log);
}
