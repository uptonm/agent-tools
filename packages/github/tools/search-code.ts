import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { searchCode } from "../operations/search-code";
import { parseRepo } from "../refs";
import { limit, text, username } from "./inputs";

export const searchCodeTool = defineGithubTool({
  name: "github_search_code",
  description:
    "Search code on GitHub's default branches: repo, path, URL and the matching lines. Searches everywhere the App can see unless you give an owner or a repo.",
  effect: "read",
  input: z.strictObject({
    query: text().describe(
      "Words to find, with GitHub's qualifiers if needed: myFunction language:typescript.",
    ),
    owner: username().optional().describe("Only this user or organization."),
    repo: text()
      .optional()
      .describe("Only this repo, as owner/name. The default repo isn't used."),
    limit,
  }),
  run: ({ repo, ...search }, { client }) =>
    searchCode(client, { ...search, repo: repo ? parseRepo(repo) : undefined }),
});
