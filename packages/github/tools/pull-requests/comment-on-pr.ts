import { z } from "zod";
import { defineGithubChange } from "../../github-tool";
import { planComment } from "../../operations/changes/issues";
import { parseItemRef } from "../../refs";
import { itemIn, markdown, pr, repo } from "../inputs";

export const commentOnPrTool = defineGithubChange({
  name: "github_comment_on_pr",
  description:
    "Comment on a pull request on GitHub, as the Agent Tools App. Everyone who follows it gets a mail. Needs confirm: true.",
  effect: "write",
  careful: "Sends to other people",
  input: z.strictObject({
    pr,
    body: markdown().describe("The comment, in Markdown."),
    repo,
  }),
  privateInputs: ["body"],
  action: ({ pr, repo }) => `comment on pull request ${itemIn(pr, repo)}`,
  plan: ({ pr, repo, body }, { client, repoFrom }) =>
    planComment(
      client,
      parseItemRef(pr, "pull", () => repoFrom(repo)),
      "pull request",
      body,
    ),
});
