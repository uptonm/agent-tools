import { z } from "zod";
import { defineGithubChange } from "../../github-tool";
import { planBranch } from "../../operations/changes/code";
import { branch, inRepo, repo, text } from "../inputs";

export const createBranchTool = defineGithubChange({
  name: "github_create_branch",
  description: "Add a branch to a GitHub repo. Needs confirm: true.",
  effect: "write",
  // It can start a build, which costs money and may deploy.
  alwaysAsks: true,
  input: z.strictObject({
    branch: branch().describe("The new branch's name."),
    from: text()
      .optional()
      .describe(
        "The branch, tag or commit to start from. Defaults to the repo's default branch.",
      ),
    repo,
  }),
  action: ({ branch, repo }) => `add the branch ${branch} ${inRepo(repo)}`,
  plan: ({ branch, from, repo }, { client, repoFrom }) =>
    planBranch(client, repoFrom(repo), branch, from),
});
