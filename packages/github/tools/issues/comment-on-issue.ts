import { z } from "zod";
import { defineGithubChange } from "../../github-tool";
import { planComment } from "../../operations/changes/issues";
import { parseItemRef } from "../../refs";
import { issue, itemIn, markdown, repo } from "../inputs";

export const commentOnIssueTool = defineGithubChange({
  name: "github_comment_on_issue",
  description:
    "Comment on an issue on GitHub, as the Agent Tools App. Everyone who follows it gets a mail. Needs confirm: true.",
  effect: "write",
  careful: "Sends to other people",
  input: z.strictObject({
    issue,
    body: markdown().describe("The comment, in Markdown."),
    repo,
  }),
  privateInputs: ["body"],
  action: ({ issue, repo }) => `comment on issue ${itemIn(issue, repo)}`,
  plan: ({ issue, repo, body }, { client, repoFrom }) =>
    planComment(
      client,
      parseItemRef(issue, "issues", () => repoFrom(repo)),
      "issue",
      body,
    ),
});
