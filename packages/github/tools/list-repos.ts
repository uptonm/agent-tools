import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { listRepos } from "../operations/list-repos";
import { limitOf, text } from "./inputs";

export const listReposTool = defineGithubTool({
  name: "github_list_repos",
  description:
    "List the GitHub repos that the App can see, last pushed first, with owner, visibility, default branch and description. Start here to learn which repos there are.",
  effect: "read",
  input: z.strictObject({
    name: text().optional().describe("Only repos with this in their name."),
    limit: limitOf(50, 200),
  }),
  run: (filters, { client }) => listRepos(client, filters),
});
