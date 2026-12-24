import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../linear-tool";
import { planRestore } from "../operations/archive-issue";
import { issueRef } from "./inputs";

export const restoreIssueTool = definePreviewedTool({
  name: "linear_restore_issue",
  description:
    "Bring back a Linear issue that was archived or deleted, with its sub-issues. A deleted one can come back for 30 days. Without confirm: true, it shows them.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({ issue: issueRef }),
  action: ({ issue }) => `restore issue ${issue} and its sub-issues`,
  ...planned(planRestore),
});
