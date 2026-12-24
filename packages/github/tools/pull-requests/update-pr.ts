import { z } from "zod";
import { defineGithubChange } from "../../github-tool";
import { planPrUpdate } from "../../operations/changes/pull-requests";
import { parseItemRef } from "../../refs";
import {
  branch,
  hasChanges,
  itemIn,
  markdown,
  pr,
  repo,
  text,
} from "../inputs";

export const updatePrTool = defineGithubChange({
  name: "github_update_pr",
  description:
    "Change a GitHub pull request's title, text or the branch it goes into, close it, or open it again. Leaves alone what you don't send. Without confirm: true, it shows what is there now.",
  effect: "destructive",
  alwaysAsks: false,
  input: z
    .strictObject({
      pr,
      title: text().max(256).optional().describe("The new title."),
      body: markdown()
        .optional()
        .describe("The new text, in Markdown. It replaces all of the old one."),
      base: branch().optional().describe("The branch it should go into."),
      state: z.enum(["open", "closed"]).optional().describe("Open or closed."),
      repo,
    })
    .refine(
      hasChanges("pr", "repo"),
      "Nothing to change. Send a title, body, base or state.",
    ),
  privateInputs: ["body"],
  action: ({ pr, repo }) => `change pull request ${itemIn(pr, repo)}`,
  plan: ({ pr, repo, ...changes }, { client, repoFrom }) =>
    planPrUpdate(
      client,
      parseItemRef(pr, "pull", () => repoFrom(repo)),
      changes,
    ),
});
