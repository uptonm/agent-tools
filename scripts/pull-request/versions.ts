import { mkdir, rename, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { $ } from "bun";
import { REPO } from "./repo";

/** The two versions that a pull request is about, and a folder of its own for each. */

/** On the disk, because on some machines /tmp is in memory. */
export const CACHE = join(homedir(), ".cache/agent-tools-pull-requests");

const git = async (...argv: string[]) =>
  (await $`git ${argv}`.cwd(REPO).quiet().text()).trim();

export interface Versions {
  /** The commit on main that the branch started from. */
  before: string;
  after: string;
  branch: string;
}

/** Throws when something isn't committed, because then the pull request would show something else. */
export async function findVersions(base = "origin/main"): Promise<Versions> {
  if (await git("status", "--porcelain")) {
    throw new Error("Commit everything first. The proof is about a commit.");
  }
  const branch = await git("branch", "--show-current");
  if (!branch) throw new Error("Switch to the branch first.");
  await git("fetch", "--quiet", "origin");
  const after = await git("rev-parse", "HEAD");
  return { before: await git("merge-base", base, after), after, branch };
}

/** Lets a build skip the types. `bun run check` looks at them, and here they'd only take time and memory. */
async function skipTypes(folder: string) {
  const app = join(folder, "apps/mcp");
  await rename(join(app, "next.config.ts"), join(app, "app.config.ts"));
  await Bun.write(
    join(app, "next.config.ts"),
    `import config from "./app.config";
export default { ...config, typescript: { ignoreBuildErrors: true } };
`,
  );
}

/** Puts a commit into a folder, with everything it needs to be built. What was there is gone. */
export async function checkOut(commit: string, folder: string): Promise<void> {
  await rm(folder, { recursive: true, force: true });
  await mkdir(folder, { recursive: true });
  await $`git archive ${commit} | tar x -C ${folder}`.cwd(REPO).quiet();
  await $`bun install --frozen-lockfile`.cwd(folder).quiet();
  await skipTypes(folder);
}
