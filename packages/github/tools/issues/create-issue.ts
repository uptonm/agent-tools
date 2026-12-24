import { z } from "zod";
import { defineGithubChange } from "../../github-tool";
import { planIssue } from "../../operations/changes/issues";
import { inRepo, markdown, names, repo, text } from "../inputs";

export const createIssueTool = defineGithubChange({
  name: "github_create_issue",
  description:
    "Open an issue in a GitHub repo, as the Agent Tools App. Refuses a label that the repo doesn't have. Needs confirm: true.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({
    title: text().max(256).describe("The title."),
    body: markdown().optional().describe("The text, in Markdown."),
    labels: names().default([]).describe("Labels, separated by commas."),
    assignees: names()
      .default([])
      .describe("GitHub usernames, separated by commas."),
    repo,
  }),
  privateInputs: ["body"],
  action: ({ title, repo }) => `open the issue "${title}" ${inRepo(repo)}`,
  plan: ({ repo, ...issue }, { client, repoFrom }) =>
    planIssue(client, repoFrom(repo), issue),
});
