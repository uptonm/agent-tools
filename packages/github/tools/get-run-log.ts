import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { getRunLog } from "../operations/get-run-log";
import { repo, run } from "./inputs";

export const getRunLogTool = defineGithubTool({
  name: "github_get_run_log",
  description:
    "Read why a GitHub Actions workflow run failed: the log of each failed job, up to its last error. Or the end of one job's log.",
  effect: "read",
  input: z.strictObject({
    run,
    repo,
    job: z
      .int()
      .positive()
      .optional()
      .describe(
        "One job's id, from github_get_run. Defaults to the failed ones.",
      ),
    lines: z
      .int()
      .min(1)
      .max(2000)
      .default(200)
      .describe("How many lines to return at most, for each job."),
  }),
  run: ({ run, repo, ...options }, { client, repoFrom }) =>
    getRunLog(client, repoFrom(repo), run, options),
});
