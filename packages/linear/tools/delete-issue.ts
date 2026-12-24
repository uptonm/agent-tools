import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../linear-tool";
import { planDelete } from "../operations/archive-issue";
import { issueRef } from "./inputs";

export const deleteIssueTool = definePreviewedTool({
  name: "linear_delete_issue",
  description:
    "Delete a Linear issue with its sub-issues. They stay in Linear's trash for 30 days. Without confirm: true, it shows them.",
  effect: "destructive",
  careful: "Deletes",
  input: z.strictObject({ issue: issueRef }),
  action: ({ issue }) => `delete issue ${issue} and its sub-issues`,
  ...planned(planDelete),
});
