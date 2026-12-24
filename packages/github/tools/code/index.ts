import type { Tool } from "@agent-tools/internal";
import { createBranchTool } from "./create-branch";
import { createReleaseTool } from "./create-release";
import { deleteBranchTool } from "./delete-branch";
import { writeFileTool } from "./write-file";

export const codeTools: readonly Tool[] = [
  createBranchTool,
  writeFileTool,
  createReleaseTool,
  deleteBranchTool,
];
