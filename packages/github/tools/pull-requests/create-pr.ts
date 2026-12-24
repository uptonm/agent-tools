import { z } from "zod";
import { defineGithubChange } from "../../github-tool";
import { planPr } from "../../operations/changes/pull-requests";
import { branch, inRepo, markdown, repo, text } from "../inputs";

export const createPrTool = defineGithubChange({
  name: "github_create_pr",
  description:
    "Open a GitHub pull request from a branch that's already on GitHub, in the same repo. Without confirm: true, it shows how many commits and files that would be.",
  effect: "write",
  alwaysAsks: false,
  input: z.strictObject({
    title: text().max(256).describe("The title."),
    head: branch().describe("The branch with the changes."),
    base: branch()
      .optional()
      .describe("The branch they go into. Defaults to the repo's default one."),
    body: markdown().optional().describe("The text, in Markdown."),
    draft: z.boolean().default(false).describe("Open it as a draft."),
    repo,
  }),
  privateInputs: ["body"],
  action: ({ title, head, repo }) =>
    `open the pull request "${title}" from ${head} ${inRepo(repo)}`,
  plan: ({ repo, ...pr }, { client, repoFrom }) =>
    planPr(client, repoFrom(repo), pr),
});
