import { z } from "zod";
import { defineGithubTool } from "../github-tool";
import { getCommit } from "../operations/commits";
import { repo, text } from "./inputs";

export const getCommitTool = defineGithubTool({
  name: "github_get_commit",
  description:
    "Get one GitHub commit: its whole message, its author, and what it changes in each file.",
  effect: "read",
  input: z.strictObject({
    commit: text().describe(
      "The commit's ID, whole or shortened. A branch or a tag stands for its newest commit.",
    ),
    repo,
  }),
  run: ({ commit, repo }, { client, repoFrom }) =>
    getCommit(client, repoFrom(repo), commit),
});
