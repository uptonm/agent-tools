import type { Tool } from "@agent-tools/internal";
import { downloadFileTool } from "./download-file";
import { exportFileTool } from "./export-file";
import { getFileTool } from "./get-file";
import { listFilesTool } from "./list-files";

export const driveTools: readonly Tool[] = [
  listFilesTool,
  getFileTool,
  downloadFileTool,
  exportFileTool,
];
