import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../linear-tool";
import { planArchive } from "../operations/archive-issue";
import { issueRef } from "./inputs";

export const archiveIssueTool = definePreviewedTool({
  name: "linear_archive_issue",
  description:
    "Archive a Linear issue with its sub-issues: they leave the normal lists, and linear_restore_issue brings them back. Without confirm: true, it shows them.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({ issue: issueRef }),
  action: ({ issue }) => `archive issue ${issue} and its sub-issues`,
  ...planned(planArchive),
});
