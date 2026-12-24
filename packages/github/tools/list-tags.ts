import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { listTags } from "../operations/list-refs";
import { limit, repo, text } from "./inputs";

export const listTagsTool = defineGithubTool({
  name: "github_list_tags",
  description:
    "List a GitHub repo's tags, newest commit first, each with its commit.",
  effect: "read",
  input: z.strictObject({
    repo,
    name: text().optional().describe("Only tags with this in their name."),
    limit,
  }),
  run: ({ repo, ...filters }, { client, repoFrom }) =>
    listTags(client, repoFrom(repo), filters),
});
