import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { getIssue } from "../operations/get-issue";
import { parseItemRef } from "../refs";
import { repo, text } from "./inputs";

export const getIssueTool = defineGithubTool({
  name: "github_get_issue",
  description: "Get one GitHub issue with its 20 newest comments.",
  effect: "read",
  input: z.strictObject({
    issue: text().describe(
      "The issue: 42, #42 or its URL. A URL says which repo by itself.",
    ),
    repo,
  }),
  run: (input, { client, repoFrom }) =>
    getIssue(
      client,
      parseItemRef(input.issue, "issues", () => repoFrom(input.repo)),
    ),
});
