import { z } from "zod";
import { defineGithubChange } from "../../github-tool";
import { planRerun } from "../../operations/changes/builds";
import { inRepo, repo, run } from "../inputs";

export const rerunWorkflowTool = defineGithubChange({
  name: "github_rerun_workflow",
  description:
    "Start a finished GitHub Actions run again, all of it or only the jobs that failed. It may deploy an older commit again. Needs confirm: true.",
  effect: "destructive",
  careful: "May go live",
  input: z.strictObject({
    run,
    onlyFailed: z
      .boolean()
      .default(false)
      .describe("Only the jobs that failed, and those that need them."),
    repo,
  }),
  action: ({ run, onlyFailed, repo }) =>
    `start ${onlyFailed ? "the failed jobs of " : ""}run ${run} ${inRepo(repo)} again`,
  plan: ({ run, onlyFailed, repo }, { client, repoFrom }) =>
    planRerun(client, repoFrom(repo), run, onlyFailed),
});
