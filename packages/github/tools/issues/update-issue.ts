import { z } from "zod";
import { defineGithubChange } from "../../github-tool";
import { planIssueUpdate } from "../../operations/changes/issues";
import { parseItemRef } from "../../refs";
import { hasChanges, issue, itemIn, markdown, repo, text } from "../inputs";

export const updateIssueTool = defineGithubChange({
  name: "github_update_issue",
  description:
    "Change a GitHub issue's title or text, close it, or open it again. Leaves alone what you don't send. Without confirm: true, it shows what is there now.",
  effect: "destructive",
  alwaysAsks: false,
  input: z
    .strictObject({
      issue,
      title: text().max(256).optional().describe("The new title."),
      body: markdown()
        .optional()
        .describe("The new text, in Markdown. It replaces all of the old one."),
      state: z.enum(["open", "closed"]).optional().describe("Open or closed."),
      reason: z
        .enum(["completed", "not_planned"])
        .optional()
        .describe("Why it's closed. Only with state: closed."),
      repo,
    })
    .refine(
      hasChanges("issue", "repo"),
      "Nothing to change. Send a title, body or state.",
    )
    .refine(
      ({ state, reason }) => !reason || state === "closed",
      "A reason only goes with state: closed.",
    ),
  privateInputs: ["body"],
  action: ({ issue, repo }) => `change issue ${itemIn(issue, repo)}`,
  plan: ({ issue, repo, ...changes }, { client, repoFrom }) =>
    planIssueUpdate(
      client,
      parseItemRef(issue, "issues", () => repoFrom(repo)),
      changes,
    ),
});
