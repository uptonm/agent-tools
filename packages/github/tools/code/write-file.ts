import { z } from "zod";
import { defineGithubChange } from "../../github-tool";
import { planFile } from "../../operations/changes/code";
import { branch, inRepo, repo, text } from "../inputs";

export const writeFileTool = defineGithubChange({
  name: "github_write_file",
  description:
    "Add or replace one text file in a GitHub repo, as one commit. Send all of the file, not only what changes. For more than one file, use git. Without confirm: true, it shows the lines that would change.",
  effect: "destructive",
  alwaysAsks: true,
  input: z.strictObject({
    path: text()
      .max(500)
      .refine(
        (path) =>
          !/^\/|\/$|\/\/|(^|\/)\.{1,2}(\/|$)|(^|\/)\.git(\/|$)/i.test(path),
        "Must be a path in the repo, such as docs/setup.md.",
      )
      .describe("Where the file goes in the repo, such as docs/setup.md."),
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
