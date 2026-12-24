import { ToolError } from "@agent-tools/internal";
import type { GithubClient } from "../../client";
import type { Repo } from "../../refs";
import { getRepo } from "../get-repo";

export const refuse = (message: string, preview?: string) =>
  new ToolError("invalid_input", message, { preview });

/** The repo that something is about to change in. Looked at first, so that a wrong name is what the caller hears about. Its `label` says who can see that change. */
export async function openRepo(client: GithubClient, repo: Repo) {
  const found = await getRepo(client, repo);
  const { nameWithOwner, visibility, isArchived, defaultBranch } = found;
  if (isArchived) {
    throw refuse(`${nameWithOwner} is archived, so nothing in it can change.`);
  }
  return { defaultBranch, label: `the ${visibility} repo ${nameWithOwner}` };
}
