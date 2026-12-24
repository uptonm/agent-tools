import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { listPrFiles } from "../operations/get-pr-diff";
import { parseItemRef } from "../refs";
import { limitOf, pr, repo } from "./inputs";

export const listPrFilesTool = defineGithubTool({
  name: "github_list_pr_files",
  description:
    "List the files that a GitHub pull request changes: how each one changed, and how many lines. github_get_pr_diff has the changes themselves.",
  effect: "read",
  input: z.strictObject({ pr, repo, limit: limitOf(100, 1000) }),
  run: ({ pr, repo, limit }, { client, repoFrom }) =>
    listPrFiles(
      client,
      parseItemRef(pr, "pull", () => repoFrom(repo)),
      limit,
    ),
});
