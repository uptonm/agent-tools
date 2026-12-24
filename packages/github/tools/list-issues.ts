import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { ISSUE_STATES, listIssues } from "../operations/list-issues";
import { limit, repo, text } from "./inputs";

export const listIssuesTool = defineGithubTool({
  name: "github_list_issues",
  description:
    "List a GitHub repo's issues, newest first, with author, labels and assignees. Leaves out pull requests.",
  effect: "read",
  input: z.strictObject({
    repo,
    state: z.enum(ISSUE_STATES).default("open").describe("Which ones."),
    label: text().optional().describe("Only issues with this label."),
    limit,
  }),
  run: ({ repo, ...filters }, { client, repoFrom }) =>
    listIssues(client, repoFrom(repo), filters),
});
