import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { listMyIssues, ORDERS } from "../operations/list-my-issues";
import { limit, text } from "./inputs";

export const listMyIssuesTool = defineLinearTool({
  name: "linear_list_my_issues",
  description:
    'List the open Linear issues assigned to me, most recently updated first. To see what to work on next, use order "actionable".',
  effect: "read",
  input: z.strictObject({
    state: text()
      .optional()
      .describe("Only this state, by name or UUID. It can be a closed one."),
    order: z
      .enum(ORDERS)
      .default("updated")
      .describe(
        '"actionable" puts work in progress first, then triage, to do and backlog, with the highest priority first in each.',
      ),
    limit: limit(25),
  }),
  run: (query, { client }) => listMyIssues(client, query),
});
