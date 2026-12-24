import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import {
  getFilePatch,
  getPrFiles,
  getPrPatch,
} from "../operations/get-pr-diff";
import { parseItemRef } from "../refs";
import { filePath, pr, repo } from "./inputs";

export const getPrDiffTool = defineGithubTool({
  name: "github_get_pr_diff",
  description:
    "Get a GitHub pull request's changes as a patch of at most 256 KB: all of them, or those of one file. Or only the names of the changed files.",
  effect: "read",
  input: z.strictObject({
    pr,
    repo,
    path: filePath()
      .optional()
      .describe("Only this file's changes, such as docs/setup.md."),
    nameOnly: z
      .boolean()
      .default(false)
      .describe("List the changed files instead of the patch."),
  }),
  run(input, { client, repoFrom }) {
    const ref = parseItemRef(input.pr, "pull", () => repoFrom(input.repo));
    if (input.nameOnly) return getPrFiles(client, ref);
    return input.path
      ? getFilePatch(client, ref, input.path)
      : getPrPatch(client, ref);
  },
});
