import type { Tool } from "@agent-tools/internal";
import { checkBranchTool } from "./tools/check-branch";
import { createBranchTool } from "./tools/create-branch";
import { graphiteExtraTools as extraTools } from "./tools/extra";
import { getBranchTool } from "./tools/get-branch";
import { listBranchesTool } from "./tools/list-branches";
import { mergeStackTool } from "./tools/merge-stack";
import { stackPublishingTools } from "./tools/publish-stack";
import { restackStackTool } from "./tools/restack-stack";
import {
  previewSubmitTool,
  pullRequestTools,
  submitStackTool,
} from "./tools/submit-stack";
import { syncStackTool } from "./tools/sync-stack";
import { trackBranchTool } from "./tools/track-branch";

export const graphiteExtraTools: readonly Tool[] = [
  ...extraTools,
  ...pullRequestTools,
  ...stackPublishingTools,
];

/** Graphite's gt, on the repository in the current folder. */
export const graphiteTools: readonly Tool[] = [
  listBranchesTool,
  getBranchTool,
  checkBranchTool,
  createBranchTool,
  trackBranchTool,
  restackStackTool,
  syncStackTool,
  previewSubmitTool,
  submitStackTool,
  mergeStackTool,
];
