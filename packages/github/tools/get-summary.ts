import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { getSummary } from "../operations/get-summary";
import { repo, username } from "./inputs";

export const getSummaryTool = defineGithubTool({
  name: "github_get_summary",
  description:
    "One briefing on a GitHub repo for one person: their open pull requests with failing checks, pull requests waiting for their review, and workflow runs that failed recently. A good start to a work session.",
  effect: "read",
  input: z.strictObject({ username: username(), repo }),
  run: (input, { client, repoFrom }) =>
    getSummary(client, repoFrom(input.repo), input.username),
});
