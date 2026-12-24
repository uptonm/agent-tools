import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { listLabels } from "../operations/list-labels";
import { limitOf, repo } from "./inputs";

export const listLabelsTool = defineGithubTool({
  name: "github_list_labels",
  description:
    "List the labels that a GitHub repo has for issues and pull requests, with what each is for.",
  effect: "read",
  input: z.strictObject({ repo, limit: limitOf(100, 500) }),
  run: ({ repo, limit }, { client, repoFrom }) =>
    listLabels(client, repoFrom(repo), limit),
});
