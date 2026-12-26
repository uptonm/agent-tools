import type { Tool } from "@agent-tools/internal";
import { withBranchApproval } from "./tools/branch-approvals";
import { checkBranchTool } from "./tools/check-branch";
import {
  createBranchOnTool,
  createBranchTool,
  insertBranchTool,
} from "./tools/create-branch";
import { graphiteExtraTools as extraTools } from "./tools/extra";
import { getBranchTool } from "./tools/get-branch";
import { getStackAndCleanUpTool, getStackTool } from "./tools/get-stack";
import { listBranchesTool } from "./tools/list-branches";
import { mergeStackTool } from "./tools/merge-stack";
import { stackPublishingTools } from "./tools/publish-stack";
import { restackStackTool } from "./tools/restack-stack";
import {
  previewSubmitTool,
  pullRequestTools,
  resubmitStackTool,
  submitStackTool,
  submitToTrunkTool,
} from "./tools/submit-stack";
import {
  syncAllTrunksTool,
  syncAndCleanUpTool,
  syncStackTool,
  syncWithoutRestackTool,
} from "./tools/sync-stack";
import { trackBranchTool } from "./tools/track-branch";

export const graphiteExtraTools: readonly Tool[] = [
  ...extraTools,
  getStackTool,
  getStackAndCleanUpTool,
  ...pullRequestTools,
  ...stackPublishingTools,
  createBranchOnTool,
  insertBranchTool,
  syncAllTrunksTool,
  syncAndCleanUpTool,
  syncWithoutRestackTool,
  submitToTrunkTool,
  resubmitStackTool,
].map((tool) => withBranchApproval(tool));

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
].map((tool) => withBranchApproval(tool));
