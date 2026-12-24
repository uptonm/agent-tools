import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { GithubClient } from "../client";
import { contentsPath, nameOf, pathOf, type Repo } from "../refs";
import { findSha, foundSchema } from "./file";

/** GitHub's two APIs have their own words for the same. */
const KINDS: Record<string, string> = {
  ...{ dir: "folder", tree: "folder", blob: "file", commit: "submodule" },
};
const kindOf = (type: string) => KINDS[type] ?? type;

const treeSchema = z.object({
  tree: z.array(
    z.object({ path: z.string(), type: z.string(), size: z.int().optional() }),
  ),
  /** GitHub leaves out some of a very large repo. */
  truncated: z.boolean(),
});

interface Options {
  /** Left out, it's the top of the repo. */
  path?: string | undefined;
  ref?: string | undefined;
  recursive: boolean;
  limit: number;
}

export async function listFiles(
  client: GithubClient,
  repo: Repo,
  { path, ref, recursive, limit }: Options,
) {
  const commit = await findSha(client, repo, ref);
  const at = `in ${nameOf(repo)}${ref ? ` at ${ref}` : ""}`;

  async function readFolder() {
    const found = await client.get({
      path: `${contentsPath(repo, path)}?ref=${commit}`,
      what: path ? `folder ${path} ${at}` : `files ${at}`,
      response: foundSchema,
    });
    if (!Array.isArray(found)) {
      throw new ToolError(
        "invalid_input",
        `${path} is a file. github_get_file shows it.`,
      );
    }
    return { entries: found, truncated: false };
  }

  async function readAll() {
    const { tree, truncated } = await client.get({
      path: `${pathOf(repo)}/git/trees/${commit}?recursive=1`,
      what: `files ${at}`,
      response: treeSchema,
    });
    return {
      entries: tree.filter((each) => !path || each.path.startsWith(`${path}/`)),
      truncated,
    };
  }

  // Also for all of it, so that a wrong name isn't taken for an empty folder.
  const folder = path || !recursive ? await readFolder() : undefined;
  const { entries, truncated } =
    recursive || !folder ? await readAll() : folder;
  return {
    commit,
    files: entries.slice(0, limit).map((entry) => ({
      path: entry.path,
      type: kindOf(entry.type),
      // A folder has none.
      size: kindOf(entry.type) === "file" ? (entry.size ?? null) : null,
    })),
    hasMore: truncated || entries.length > limit,
  };
}
