import { z } from "zod";
import { defineGithubChange } from "../../github-tool";
import { planFile } from "../../operations/changes/code";
import { branch, filePath, inRepo, repo, text } from "../inputs";

export const writeFileTool = defineGithubChange({
  name: "github_write_file",
  description:
    "Add or replace one text file in a GitHub repo, as one commit. Send all of the file, not only what changes. For more than one file, use git. The owner approves each one that goes straight onto the default branch, so use another branch and a pull request. Without confirm: true, it shows the lines that would change.",
  effect: "destructive",
  // Its plan asks when it goes onto the default branch.
  alwaysAsks: false,
  input: z.strictObject({
    path: filePath().describe(
      "Where the file goes in the repo, such as docs/setup.md.",
    ),
    content: z.string().max(200_000).describe("The whole file, as text."),
    message: text().max(2_000).describe("The commit's message."),
    branch: branch()
      .optional()
      .describe("The branch. Defaults to the repo's default one."),
    repo,
  }),
  privateInputs: ["content"],
  action: ({ path, branch, repo }) =>
    `write ${path} on ${branch ?? "the default branch"} ${inRepo(repo)}`,
  plan: ({ repo, ...file }, { client, repoFrom }) =>
    planFile(client, repoFrom(repo), file),
});
