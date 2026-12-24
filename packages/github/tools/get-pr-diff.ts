import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { getPrFiles, getPrPatch } from "../operations/get-pr-diff";
import { parseItemRef } from "../refs";
import { pr, repo } from "./inputs";

export const getPrDiffTool = defineGithubTool({
  name: "github_get_pr_diff",
  description:
    "Get a GitHub pull request's changes as a patch of at most 256 KB, or only the names of the changed files.",
  effect: "read",
  input: z.strictObject({
    pr,
    repo,
    nameOnly: z
      .boolean()
      .default(false)
      .describe("List the changed files instead of the patch."),
  }),
  run(input, { client, repoFrom }) {
    const ref = parseItemRef(input.pr, "pull", () => repoFrom(input.repo));
    return input.nameOnly ? getPrFiles(client, ref) : getPrPatch(client, ref);
  },
});
