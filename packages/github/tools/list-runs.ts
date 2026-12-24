import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { listRuns, RUN_STATUSES } from "../operations/list-runs";
import { limit, repo, text } from "./inputs";

export const listRunsTool = defineGithubTool({
  name: "github_list_runs",
  description:
    "List a GitHub repo's Actions workflow runs, newest first, with status, conclusion and branch.",
  effect: "read",
  input: z.strictObject({
    repo,
    branch: text().optional().describe("Only runs on this branch."),
    status: z
      .enum(RUN_STATUSES)
      .optional()
      .describe("Only runs with this status or conclusion."),
    limit,
  }),
  run: ({ repo, ...filters }, { client, repoFrom }) =>
    listRuns(client, repoFrom(repo), filters),
});
