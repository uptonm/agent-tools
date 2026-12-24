import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { listReleases } from "../operations/list-releases";
import { limit, repo } from "./inputs";

export const listReleasesTool = defineGithubTool({
  name: "github_list_releases",
  description:
    "List a GitHub repo's published releases, newest first: tag, name, date and whether it is a prerelease.",
  effect: "read",
  input: z.strictObject({ repo, limit }),
  run: (input, { client, repoFrom }) =>
    listReleases(client, repoFrom(input.repo), input.limit),
});
