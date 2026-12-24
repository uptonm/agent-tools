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

const dateOrTime = z.union([z.iso.date(), z.iso.datetime({ offset: true })]);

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
    // Not a union of the two: the CLI makes no flag of that.
    updatedSince: text()
      .refine(
        (when) => dateOrTime.safeParse(when).success,
        "Must be a date or a time, such as 2026-12-24.",
      )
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
