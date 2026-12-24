import type { Tool } from "@agent-tools/internal";
import { assignIssueTool } from "./assign-issue";
import { commentOnIssueTool } from "./comment-on-issue";
import { createIssueTool } from "./create-issue";
import { labelIssueTool } from "./label-issue";
import { updateIssueTool } from "./update-issue";

export const issueTools: readonly Tool[] = [
  createIssueTool,
  updateIssueTool,
  commentOnIssueTool,
  labelIssueTool,
  assignIssueTool,
];
