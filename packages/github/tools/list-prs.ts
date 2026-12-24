import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { listPrs, PR_STATES } from "../operations/list-prs";
import { limit, repo, username } from "./inputs";

export const listPrsTool = defineGithubTool({
  name: "github_list_prs",
  description:
    "List a GitHub repo's pull requests, newest first, with author, branches and draft state.",
  effect: "read",
  input: z.strictObject({
    repo,
    state: z
      .enum(PR_STATES)
      .default("open")
      .describe("Which ones. closed includes merged."),
    author: username().optional(),
    limit,
  }),
  run: ({ repo, ...filters }, { client, repoFrom }) =>
    listPrs(client, repoFrom(repo), filters),
});
