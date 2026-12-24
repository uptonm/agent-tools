import { z } from "zod";
import { defineGithubChange } from "../../github-tool";
import {
  MERGE_METHODS,
  planMerge,
} from "../../operations/changes/pull-requests";
import { parseItemRef } from "../../refs";
import { itemIn, pr, repo } from "../inputs";

export const mergePrTool = defineGithubChange({
  name: "github_merge_pr",
  description:
    "Merge a GitHub pull request, which may start a deploy. Refuses a draft and one with conflicts, and when a commit was added since it was looked at. Without confirm: true, it shows the commit, the size and whether the checks passed.",
  effect: "destructive",
  careful: "May go live",
  input: z.strictObject({
    pr,
    method: z
      .enum(MERGE_METHODS)
      .default("merge")
      .describe("How. The repo may not allow each of them."),
    repo,
  }),
  action: ({ pr, repo, method }) =>
    `merge pull request ${itemIn(pr, repo)} with the method "${method}"`,
  plan: ({ pr, repo, method }, { client, repoFrom }) =>
    planMerge(
      client,
      parseItemRef(pr, "pull", () => repoFrom(repo)),
      method,
    ),
});
