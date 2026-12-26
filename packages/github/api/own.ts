import { pathPart, ToolError } from "@agent-tools/internal";
import type { ApiRequest } from "@agent-tools/internal/api";
import { z } from "zod";
import { isBranchName } from "../refs";

const repoInfo = z.object({ default_branch: z.string().min(1) });
const branchInfo = z.object({ name: z.string(), protected: z.boolean() });
const branchRules = z.array(z.object({ type: z.string() }));
const inputs = z.record(z.string(), z.unknown());

function refused(): never {
  throw new ToolError(
    "not_allowed",
    "Choose a branch with a confirmed name and no protection or rules. Use the GitHub file or pull request tool for changes to the default branch.",
  );
}

/**
 * Checks the destination on the same repository and credential as the change.
 * POST git/blobs writes a blob without attaching it to a branch.
 * POST git/trees writes a tree without attaching it to a branch.
 * POST git/commits writes a commit object without advancing a branch.
 * POST git/tags writes an annotated tag object without creating a tag ref.
 * DELETE releases/{release_id} removes release metadata and leaves the Git tag.
 * Branch creation, branch deletion, file writes and pull merges use the handmade tools.
 */
export async function checkBranch(
  request: ApiRequest,
  read: (address: string) => Promise<Response>,
): Promise<void> {
  const repo = /^\/repos\/[^/]+\/[^/]+/.exec(request.path)?.[0];
  if (!repo) return;
  const route = request.path.slice(repo.length);
  const field =
    request.method === "POST" && route === "/merges"
      ? "base"
      : (request.method === "POST" && route === "/merge-upstream") ||
          (request.method === "DELETE" && /^\/contents\/[^/]+$/.test(route))
        ? "branch"
        : undefined;
  if (!field) return;

  async function proved<Schema extends z.ZodType>(
    path: string,
    schema: Schema,
  ) {
    try {
      const response = await read(path);
      if (!response.ok) {
        await response.body?.cancel();
        return refused();
      }
      const value = schema.safeParse(await response.json());
      if (value.success) return value.data;
    } catch {
      return refused();
    }
    return refused();
  }

  const body = inputs.parse(JSON.parse(request.body ?? "{}"));
  const branch = body[field];
  if (typeof branch !== "string" || !isBranchName(branch)) return refused();
  const { default_branch: defaultBranch } = await proved(repo, repoInfo);
  if (branch === defaultBranch) return refused();
  const part = pathPart(branch);
  const known = await proved(`${repo}/branches/${part}`, branchInfo);
  if (known.name !== branch || known.protected) return refused();
  const rules = await proved(
    `${repo}/rules/branches/${part}?per_page=100`,
    branchRules,
  );
  if (rules.length) return refused();
}
