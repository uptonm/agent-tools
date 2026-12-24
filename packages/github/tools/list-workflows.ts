import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { listWorkflows } from "../operations/list-workflows";
import { limit, repo } from "./inputs";

export const listWorkflowsTool = defineGithubTool({
  name: "github_list_workflows",
  description:
    "List a GitHub repo's Actions workflows, with the file of each and whether it's on.",
  effect: "read",
  input: z.strictObject({ repo, limit }),
  run: ({ repo, limit }, { client, repoFrom }) =>
    listWorkflows(client, repoFrom(repo), limit),
});
