import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { createLinearClient } from "../client";
import { listMyIssues } from "../operations/list-my-issues";

export const listMyIssuesTool = defineTool({
  name: "linear_list_my_issues",
  description:
    "List the open Linear issues assigned to me, most recently updated first.",
  effect: "read",
  input: z.strictObject({
    limit: z
      .int()
      .min(1)
      .max(100)
      .default(25)
      .describe("How many issues to return."),
  }),
  async run({ limit }, { userId, keys }) {
    const client = createLinearClient(await keys.get(userId, "linear"));
    return listMyIssues(client, limit);
  },
});
