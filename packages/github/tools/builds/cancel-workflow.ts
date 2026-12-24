import { z } from "zod";
import { defineGithubChange } from "../../github-tool";
import { planCancel } from "../../operations/changes/builds";
import { inRepo, repo, run } from "../inputs";

export const cancelWorkflowTool = defineGithubChange({
  name: "github_cancel_workflow",
  description:
    "Stop a GitHub Actions run that hasn't finished. Needs confirm: true.",
  effect: "destructive",
  careful: "Stops what's running",
  input: z.strictObject({ run, repo }),
  action: ({ run, repo }) => `stop run ${run} ${inRepo(repo)}`,
  plan: ({ run, repo }, { client, repoFrom }) =>
    planCancel(client, repoFrom(repo), run),
});
