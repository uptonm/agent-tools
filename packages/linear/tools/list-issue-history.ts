import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { listIssueHistory } from "../operations/issue-history";
import { issueRef, limit, pageToken } from "./inputs";

export const listIssueHistoryTool = defineLinearTool({
  name: "linear_list_issue_history",
  description:
    "See who changed what on a Linear issue and when, newest first. Linear may put changes that one person makes shortly after each other into one.",
  effect: "read",
  input: z.strictObject({ issue: issueRef, limit: limit(30), pageToken }),
  run: (input, { client }) => listIssueHistory(client, input),
});
