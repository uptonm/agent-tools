import { z } from "zod";
import { defineGithubChange } from "../../github-tool";
import { planAssignees } from "../../operations/changes/issues";
import { parseAnyRef } from "../../refs";
import { item, itemIn, names, repo } from "../inputs";

export const assignIssueTool = defineGithubChange({
  name: "github_assign_issue",
  description:
    "Assign people to a GitHub issue or pull request, or take them off. GitHub tells whoever is new. Needs confirm: true.",
  effect: "destructive",
  careful: "Tells other people",
  input: z
    .strictObject({
      item,
      add: names()
        .default([])
        .describe("GitHub usernames to add, separated by commas."),
      remove: names()
        .default([])
        .describe("GitHub usernames to take off, separated by commas."),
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
  action: ({ item, repo }) => `change who is assigned to ${itemIn(item, repo)}`,
  plan: ({ item, repo, add, remove }, { client, repoFrom }) =>
    planAssignees(
      client,
      parseAnyRef(item, () => repoFrom(repo)),
      add,
      remove,
    ),
});
