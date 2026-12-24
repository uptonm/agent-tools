import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { listReviews } from "../operations/conversation";
import { parseItemRef } from "../refs";
import { before, limit, pr, repo } from "./inputs";

export const listPrReviewsTool = defineGithubTool({
  name: "github_list_pr_reviews",
  description:
    "List the reviews of a GitHub pull request: who approved it or asked for changes, when, and what they wrote. Comments on lines of code are in github_list_pr_threads.",
  effect: "read",
  input: z.strictObject({ pr, repo, limit, before }),
  run: ({ pr, repo, ...page }, { client, repoFrom }) =>
    listReviews(
      client,
      parseItemRef(pr, "pull", () => repoFrom(repo)),
      page,
    ),
});
