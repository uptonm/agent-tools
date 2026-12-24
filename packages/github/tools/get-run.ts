import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { getRun } from "../operations/get-run";
import { repo } from "./inputs";

export const getRunTool = defineGithubTool({
  name: "github_get_run",
  description:
    "Get one GitHub Actions workflow run: its jobs with their conclusions, and how long each took.",
  effect: "read",
  input: z.strictObject({
    run: z.int().positive().describe("The run's id, from github_list_runs."),
    repo,
  }),
  run: ({ run, repo }, { client, repoFrom }) =>
    getRun(client, repoFrom(repo), run),
});
