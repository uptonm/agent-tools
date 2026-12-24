import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { listCommits } from "../operations/commits";
import { filePath, limit, ref, repo, text, username } from "./inputs";

export const listCommitsTool = defineGithubTool({
  name: "github_list_commits",
  description:
    "List the commits on a GitHub branch, newest first, with author, date and the first line of the message.",
  effect: "read",
  input: z.strictObject({
    repo,
    ref,
    path: filePath()
      .optional()
      .describe("Only commits that change this file or folder."),
    author: username().optional(),
    since: text()
      .refine((value) => !Number.isNaN(Date.parse(value)), "Must be a date.")
      .optional()
      .describe("Only commits after this date, such as 2026-01-31."),
    limit,
  }),
  run: ({ repo, ...filters }, { client, repoFrom }) =>
    listCommits(client, repoFrom(repo), filters),
});
