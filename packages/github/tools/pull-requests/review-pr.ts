import { z } from "zod";
import { defineGithubChange } from "../../github-tool";
import {
  planReview,
  type Verdict,
} from "../../operations/changes/pull-requests";
import { parseItemRef } from "../../refs";
import { itemIn, markdown, pr, repo } from "../inputs";

const VERDICTS = ["comment", "request_changes"] as const satisfies Verdict[];

export const reviewPrTool = defineGithubChange({
  name: "github_review_pr",
  description:
    "Review a GitHub pull request as the Agent Tools App: comment on it, or request changes. It can't approve one, because that's for a person. Needs confirm: true.",
  effect: "write",
  careful: "Sends to other people",
  input: z.strictObject({
    pr,
    verdict: z
      .enum(VERDICTS)
      .default("comment")
      .describe("Whether it only comments, or requests changes."),
    body: markdown().describe("The review, in Markdown."),
    repo,
  }),
  privateInputs: ["body"],
  action: ({ pr, repo, verdict }) =>
    `${verdict === "comment" ? "review" : "request changes to"} pull request ${itemIn(pr, repo)}`,
  plan: ({ pr, repo, verdict, body }, { client, repoFrom }) =>
    planReview(
      client,
      parseItemRef(pr, "pull", () => repoFrom(repo)),
      verdict,
      body,
    ),
});
