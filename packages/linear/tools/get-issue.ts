import { z } from "zod";
import { defineLinearTool } from "../linear-tool";
import { getIssue } from "../operations/get-issue";
import { issueRef } from "./inputs";

export const getIssueTool = defineLinearTool({
  name: "linear_get_issue",
  description:
    "Get one Linear issue in full: description, state, labels, project, cycle, parent, relations and how many comments it has.",
  effect: "read",
  input: z.strictObject({ issue: issueRef }),
  run: ({ issue }, { client }) => getIssue(client, issue),
});
