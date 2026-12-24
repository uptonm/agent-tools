import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { getPr } from "../operations/get-pr";
import { parseItemRef } from "../refs";
import { pr, repo } from "./inputs";

export const getPrTool = defineGithubTool({
  name: "github_get_pr",
  description:
    "Get one GitHub pull request: description, reviews, whether it can be merged, branches, labels, and links to other pull requests in its stack.",
  effect: "read",
  input: z.strictObject({ pr, repo }),
  run: (input, { client, repoFrom }) =>
    getPr(
      client,
      parseItemRef(input.pr, "pull", () => repoFrom(input.repo)),
    ),
});
