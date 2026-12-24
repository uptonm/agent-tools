import { z } from "zod";
import { defineGithubChange } from "../../github-tool";
import { planRelease } from "../../operations/changes/code";
import { isBranchName as isTagName } from "../../refs";
import { inRepo, markdown, newName, repo, text } from "../inputs";

export const createReleaseTool = defineGithubChange({
  name: "github_create_release",
  description:
    "Publish a release in a GitHub repo, or save it as a draft. Adds the tag when it isn't there yet. Without confirm: true, it shows which commit that would be.",
  effect: "write",
  careful: "Goes out to others",
  input: z.strictObject({
    tag: text()
      .refine(isTagName, "Must be the name of a tag.")
      .describe("The tag, such as v1.2.0."),
    target: text()
      .optional()
      .describe(
        "The branch or commit for a new tag. Defaults to the repo's default branch.",
      ),
    name: newName().optional().describe("The title. Defaults to the tag."),
    notes: markdown().optional().describe("What's new, in Markdown."),
    draft: z.boolean().default(false).describe("Only save it as a draft."),
    prerelease: z
      .boolean()
      .default(false)
      .describe("Mark it as a pre-release."),
    repo,
  }),
  privateInputs: ["notes"],
  action: ({ tag, draft, repo }) =>
    `${draft ? "save a draft of" : "publish"} the release ${tag} ${inRepo(repo)}`,
  plan: ({ repo, ...release }, { client, repoFrom }) =>
    planRelease(client, repoFrom(repo), release),
});
