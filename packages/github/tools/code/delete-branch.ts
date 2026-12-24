import { z } from "zod";
import { defineGithubChange } from "../../github-tool";
import { planBranchRemoval } from "../../operations/changes/code";
import { branch, inRepo, repo } from "../inputs";

export const deleteBranchTool = defineGithubChange({
  name: "github_delete_branch",
  description:
    "Delete a branch from a GitHub repo. Refuses the default branch and protected ones. Without confirm: true, it shows the last commit, and how many aren't in the default branch.",
  effect: "destructive",
  careful: "Deletes",
  input: z.strictObject({
    branch: branch().describe("The branch."),
    repo,
  }),
  action: ({ branch, repo }) => `delete the branch ${branch} ${inRepo(repo)}`,
  plan: ({ branch, repo }, { client, repoFrom }) =>
    planBranchRemoval(client, repoFrom(repo), branch),
});
