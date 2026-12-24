import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { listComments } from "../operations/conversation";
import { parseAnyRef } from "../refs";
import { before, item, limit, repo } from "./inputs";

export const listCommentsTool = defineGithubTool({
  name: "github_list_comments",
  description:
    "List the comments on a GitHub issue or pull request with their whole text. It starts with the newest ones, and `before` goes further back. Comments on lines of code are in github_list_pr_threads.",
  effect: "read",
  input: z.strictObject({ item, repo, limit, before }),
  run: ({ item, repo, ...page }, { client, repoFrom }) =>
    listComments(
      client,
      parseAnyRef(item, () => repoFrom(repo)),
      page,
    ),
});
