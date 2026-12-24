import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { listIssues } from "../operations/list-issues";
import {
  assignee,
  limit,
  pageToken,
  projectRef,
  teamToRead,
  text,
} from "./inputs";

export const listIssuesTool = defineLinearTool({
  name: "linear_list_issues",
  description:
    "List Linear issues, most recently updated first. Filter by team, state, assignee, project or when it last changed.",
  effect: "read",
  input: z.strictObject({
    team: teamToRead,
    state: text()
      .optional()
      .describe("The state's name or UUID, from linear_list_states."),
    assignee,
    project: projectRef.optional(),
    updatedSince: z
      .union([z.iso.date(), z.iso.datetime({ offset: true })])
      .optional()
      .describe(
        "Only what changed since then: 2026-12-24, which starts at midnight UTC, or 2026-12-24T14:30:00-05:00.",
      ),
    archived: z
      .boolean()
      .default(false)
      .describe("The archived ones instead. Deleted ones aren't listed."),
    limit: limit(30),
    pageToken,
  }),
  run: ({ team, ...query }, { client, defaultTeam }) =>
    listIssues(client, { ...query, team: team ?? defaultTeam }),
});
