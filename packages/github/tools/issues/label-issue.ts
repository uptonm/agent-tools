import { z } from "zod";
import { defineGithubChange } from "../../github-tool";
import { planLabels } from "../../operations/changes/issues";
import { parseAnyRef } from "../../refs";
import { item, itemIn, names, repo } from "../inputs";

export const labelIssueTool = defineGithubChange({
  name: "github_label_issue",
  description:
    "Add labels to a GitHub issue or pull request, or take them off. Leaves its other labels alone, and refuses one that the repo doesn't have. Needs confirm: true.",
  effect: "destructive",
  // A merge queue can wait for a label, and then merges the pull request.
  alwaysAsks: true,
  input: z
    .strictObject({
      item,
      add: names().default([]).describe("Labels to add, separated by commas."),
      remove: names()
        .default([])
        .describe("Labels to take off, separated by commas."),
      repo,
    })
    .refine(
      ({ add, remove }) => add.length + remove.length > 0,
      "Nothing to change. Send add, remove or both.",
    )
    .refine(
      ({ add, remove }) => !add.some((name) => remove.includes(name)),
      "The same name can't be in add and remove.",
    ),
  action: ({ item, repo }) => `change the labels of ${itemIn(item, repo)}`,
  plan: ({ item, repo, add, remove }, { client, repoFrom }) =>
    planLabels(
      client,
      parseAnyRef(item, () => repoFrom(repo)),
      add,
      remove,
    ),
});
