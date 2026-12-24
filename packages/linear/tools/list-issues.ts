import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { listIssues } from "../operations/list-issues";
import { assignee, limit, projectRef, teamToRead, text } from "./inputs";

export const listIssuesTool = defineLinearTool({
  name: "linear_list_issues",
  description:
    "List Linear issues, most recently updated first. Filter by team, state, assignee or project.",
  effect: "read",
  input: z.strictObject({
    team: teamToRead,
    state: text().optional().describe("The state's name or UUID."),
    assignee,
    project: projectRef.optional(),
    limit: limit(30),
  }),
  run: ({ team, ...query }, { client, defaultTeam }) =>
    listIssues(client, { ...query, team: team ?? defaultTeam }),
});
