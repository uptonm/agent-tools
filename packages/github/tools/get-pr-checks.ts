import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { getPrChecks } from "../operations/get-pr-checks";
import { parseItemRef } from "../refs";
import { pr, repo } from "./inputs";

export const getPrChecksTool = defineGithubTool({
  name: "github_get_pr_checks",
  description:
    "Count a GitHub pull request's CI checks by outcome, and name the failing ones.",
  effect: "read",
  input: z.strictObject({ pr, repo }),
  run: (input, { client, repoFrom }) =>
    getPrChecks(
      client,
      parseItemRef(input.pr, "pull", () => repoFrom(input.repo)),
    ),
});
