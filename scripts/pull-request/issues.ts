import { join } from "node:path";
import { $ } from "bun";
import type { Issue } from "./links";
import { REPO } from "./repo";

/** Issues in Linear, through our own CLI as it is in this checkout, with this machine's sign-in. */

const CLI = join(REPO, "apps/cli/index.ts");

async function linear(...argv: string[]) {
  const { exitCode, stdout, stderr } = await $`bun ${CLI} linear ${argv}`
    .quiet()
    .nothrow();
  if (exitCode !== 0) throw new Error(stderr.toString().trim());
  return JSON.parse(stdout.toString());
}

/** Throws when there's no such issue. */
export async function readIssue(id: string): Promise<Issue> {
  const { issue } = await linear("get-issue", "--issue", id).catch((error) => {
    throw new Error(`Linear has no ${id} for us: ${error.message}`);
  });
  return { id: issue.identifier, title: issue.title };
}

/** Puts the pull request's link on an issue. */
export async function attachLink(id: string, url: string, title: string) {
  const link = ["--url", url, "--title", title];
  await linear("attach-link", "--issue", id, ...link, "--confirm").catch(
    (error) => {
      // Linear refuses the same one again, and then all is well.
      if (!error.message.includes("already been linked")) throw error;
    },
  );
}
