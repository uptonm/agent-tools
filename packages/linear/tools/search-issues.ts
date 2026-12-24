import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { searchIssues } from "../operations/search-issues";
import { limit, teamToRead, text } from "./inputs";

export const searchIssuesTool = defineLinearTool({
  name: "linear_search_issues",
  description: "Search the full text of Linear issues, best match first.",
  effect: "read",
  input: z.strictObject({
    query: text().describe("What to search for."),
    team: teamToRead,
    limit: limit(30),
  }),
  run: ({ team, ...search }, { client, defaultTeam }) =>
    searchIssues(client, { ...search, team: team ?? defaultTeam }),
});
