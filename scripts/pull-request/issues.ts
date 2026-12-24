import { chmod, exists, mkdir, rename } from "node:fs/promises";
import { join } from "node:path";
import type { Issue } from "./links";
import { ask } from "./repo";
import { CACHE } from "./versions";

/** Issues in Linear, through our own CLI, with this machine's sign-in. */

/**
 * A released one, because it works with real issues: the one that's installed,
 * or the newest. Never the code of a branch.
 */
async function findCli(): Promise<string> {
  const installed = Bun.which("agent-tools");
  if (installed) return installed;
  const [{ tagName = "" } = {}]: { tagName?: string }[] = JSON.parse(
    await ask(["gh", "release", "list", "--limit", "1", "--json", "tagName"]),
  );
  const folder = join(CACHE, "cli");
  const cli = join(folder, `agent-tools-${tagName}`);
  if (await exists(cli)) return cli;
  await mkdir(folder, { recursive: true });
  // In two steps, because another run may do the same.
  const file = `${cli}.${process.pid}`;
  const name = `agent-tools-${process.platform}-${process.arch}`;
  const what = ["--pattern", name, "--output", file];
  await ask(["gh", "release", "download", tagName, ...what]);
  await chmod(file, 0o755);
  await rename(file, cli);
  return cli;
}

let found: Promise<string> | undefined;

async function linear(...argv: string[]) {
  found ??= findCli();
  return JSON.parse(await ask([await found, "linear", ...argv]));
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
