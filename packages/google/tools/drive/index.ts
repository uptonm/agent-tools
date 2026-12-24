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
import { listFoldersTool, listSharedDrivesTool } from "./list-places";
import { appendRowsTool, readSheetTool, writeCellsTool } from "./sheets";

export const driveTools: readonly Tool[] = [
  ...listFilesTool,
  listFoldersTool,
  listSharedDrivesTool,
  ...getFileTool,
  ...downloadFileTool,
  ...exportFileTool,
  readSheetTool,
  listFileAccessTool,
];

/** Through Google's servers. Offered once `packages/google/parts.ts` says so. */
export const driveChanges: readonly Tool[] = [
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
