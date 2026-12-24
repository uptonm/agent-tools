import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { listThreads } from "../operations/conversation";
import { parseItemRef } from "../refs";
import { limit, pr, repo } from "./inputs";

export const listPrThreadsTool = defineGithubTool({
  name: "github_list_pr_threads",
  description:
    "List what reviewers wrote on lines of code in a GitHub pull request: file, line, the comments with their answers, and whether it's resolved.",
  effect: "read",
  input: z.strictObject({
    pr,
    repo,
    unresolvedOnly: z
      .boolean()
      .default(false)
      .describe("Leave out what is resolved."),
    limit,
  }),
  run: ({ pr, repo, ...filters }, { client, repoFrom }) =>
    listThreads(
      client,
      parseItemRef(pr, "pull", () => repoFrom(repo)),
      filters,
    ),
});
