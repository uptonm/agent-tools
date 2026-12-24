import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { listBranches } from "../operations/list-refs";
import { limit, repo, text } from "./inputs";

export const listBranchesTool = defineGithubTool({
  name: "github_list_branches",
  description:
    "List a GitHub repo's branches by name, each with its newest commit, and say which one is the default.",
  effect: "read",
  input: z.strictObject({
    repo,
    name: text().optional().describe("Only branches with this in their name."),
    limit,
  }),
  run: ({ repo, ...filters }, { client, repoFrom }) =>
    listBranches(client, repoFrom(repo), filters),
});
