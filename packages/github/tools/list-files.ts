import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { listFiles } from "../operations/list-files";
import { filePath, limitOf, ref, repo } from "./inputs";

export const listFilesTool = defineGithubTool({
  name: "github_list_files",
  description:
    "List the files and folders in a GitHub repo, or in one of its folders, at a branch, tag or commit.",
  effect: "read",
  input: z.strictObject({
    path: filePath()
      .optional()
      .describe("The folder, such as docs. Defaults to the top of the repo."),
    repo,
    ref,
    recursive: z
      .boolean()
      .default(false)
      .describe("Also what's in the folders below."),
    limit: limitOf(200, 1000),
  }),
  run: ({ repo, ...options }, { client, repoFrom }) =>
    listFiles(client, repoFrom(repo), options),
});
