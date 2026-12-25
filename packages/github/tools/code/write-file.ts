import { z } from "zod";
import { defineGithubChange } from "../../github-tool";
import { planFile } from "../../operations/changes/code";
import { branch, filePath, inRepo, repo, text } from "../inputs";

const file = {
  path: filePath().describe(
    "Where the file goes in the repo, such as docs/setup.md.",
  ),
  content: z.string().max(200_000).describe("The whole file, as text."),
  message: text().max(2_000).describe("The commit's message."),
};

export const writeFileTool = defineGithubChange({
  name: "github_write_file",
  title: "Write file to a branch",
  description:
    "Add or replace one text file on a branch of a GitHub repo, as one commit. Send all of the file, not only what changes. For more than one file, use git. Refuses the default branch: use another one and a pull request, or github_write_file_to_default_branch. Without confirm: true, it shows the lines that would change.",
  effect: "destructive",
  careful: false,
  input: z.strictObject({
    ...file,
    branch: branch().describe("The branch. Not the repo's default one."),
    repo,
  }),
  privateInputs: ["content"],
  action: ({ path, branch, repo }) =>
    `write ${path} on ${branch} ${inRepo(repo)}`,
  plan: ({ repo, ...file }, { client, repoFrom }) =>
    planFile(client, repoFrom(repo), file),
});

export const writeFileToDefaultBranchTool = defineGithubChange({
  name: "github_write_file_to_default_branch",
  title: "Write file to the default branch",
  description:
    "Add or replace one text file straight on the default branch of a GitHub repo, as one commit. If a commit there starts a deploy, it goes live. Refuses when a rule of the repo asks for a pull request or passed checks. For anything that somebody should look at first, use github_write_file on another branch and a pull request. Without confirm: true, it shows the lines that would change.",
  effect: "destructive",
  careful: "May go live",
  input: z.strictObject({ ...file, repo }),
  privateInputs: ["content"],
  action: ({ path, repo }) =>
    `write ${path} on the default branch ${inRepo(repo)}`,
  plan: ({ repo, ...file }, { client, repoFrom }) =>
    planFile(client, repoFrom(repo), file),
});
