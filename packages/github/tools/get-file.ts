import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { getFile } from "../operations/get-file";
import { filePath, ref, repo } from "./inputs";

export const getFileTool = defineGithubTool({
  name: "github_get_file",
  description:
    "Read a text file in a GitHub repo, at a branch, tag or commit. A long one comes in parts: ask again from `nextLine`.",
  effect: "read",
  input: z.strictObject({
    path: filePath().describe("The file, such as docs/setup.md."),
    repo,
    ref,
    fromLine: z
      .int()
      .min(1)
      .default(1)
      .describe("The first line to return. The file starts at 1."),
    lines: z
      .int()
      .min(1)
      .max(5000)
      .default(2000)
      .describe("How many lines to return at most."),
  }),
  run: ({ path, repo, ...options }, { client, repoFrom }) =>
    getFile(client, repoFrom(repo), path, options),
});
