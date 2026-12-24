import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { getRepo } from "../operations/get-repo";
import { repo } from "./inputs";

export const getRepoTool = defineGithubTool({
  name: "github_get_repo",
  description:
    "Get a GitHub repo's default branch, visibility and description, and whether it is a fork or archived.",
  effect: "read",
  input: z.strictObject({ repo }),
  run: (input, { client, repoFrom }) => getRepo(client, repoFrom(input.repo)),
});
