import type { Tool } from "@agent-tools/internal";
import {
  copyFileTool,
  moveFileTool,
  renameFileTool,
  shareFileTool,
  trashFileTool,
} from "./change-files";
import {
  createDocTool,
  createFolderTool,
  createSheetTool,
  uploadFileTool,
} from "./create-files";
import { appendToDocTool, replaceInDocTool } from "./documents";
import { downloadFileTool } from "./download-file";
import { exportFileTool } from "./export-file";
import { getFileTool } from "./get-file";
import { listFileAccessTool } from "./list-file-access";
import { listFilesTool } from "./list-files";
import { appendRowsTool, readSheetTool, writeCellsTool } from "./sheets";

export const driveTools: readonly Tool[] = [
  ...listFilesTool,
  ...getFileTool,
  ...downloadFileTool,
  ...exportFileTool,
  readSheetTool,
  listFileAccessTool,
];

/** For changing files. A part of its own, so agents can read files without it. */
export const driveFileTools: readonly Tool[] = [
  uploadFileTool,
  createFolderTool,
  createDocTool,
  createSheetTool,
  renameFileTool,
  copyFileTool,
  moveFileTool,
  trashFileTool,
  shareFileTool,
  appendToDocTool,
  replaceInDocTool,
  appendRowsTool,
  writeCellsTool,
];
