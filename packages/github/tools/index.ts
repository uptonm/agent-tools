import type { Tool } from "@agent-tools/internal";
import { buildTools } from "./builds";
import { codeTools } from "./code";
import { getCommitTool } from "./get-commit";
import { getFileTool } from "./get-file";
import { getIssueTool } from "./get-issue";
import { getPrTool } from "./get-pr";
import { getPrChecksTool } from "./get-pr-checks";
import { getPrDiffTool } from "./get-pr-diff";
import { getRepoTool } from "./get-repo";
import { getRunTool } from "./get-run";
import { getRunLogTool } from "./get-run-log";
import { getSummaryTool } from "./get-summary";
import { issueTools } from "./issues";
import { listBranchesTool } from "./list-branches";
import { listCommentsTool } from "./list-comments";
import { listCommitsTool } from "./list-commits";
import { listFilesTool } from "./list-files";
import { listIssuesTool } from "./list-issues";
import { listLabelsTool } from "./list-labels";
import { listPrFilesTool } from "./list-pr-files";
import { listPrReviewsTool } from "./list-pr-reviews";
import { listPrThreadsTool } from "./list-pr-threads";
import { listPrsTool } from "./list-prs";
import { listReleasesTool } from "./list-releases";
import { listReposTool } from "./list-repos";
import { listRunsTool } from "./list-runs";
import { listTagsTool } from "./list-tags";
import { listWorkflowsTool } from "./list-workflows";
import { pullRequestTools } from "./pull-requests";
import { searchCodeTool } from "./search-code";

export const tools: readonly Tool[] = [
  getSummaryTool,
  listReposTool,
  getRepoTool,
  listBranchesTool,
  listTagsTool,
  listCommitsTool,
  getCommitTool,
  listFilesTool,
  getFileTool,
  searchCodeTool,
  listPrsTool,
  getPrTool,
  getPrChecksTool,
  listPrFilesTool,
  getPrDiffTool,
  listPrReviewsTool,
  listPrThreadsTool,
  listIssuesTool,
  getIssueTool,
  listCommentsTool,
  listLabelsTool,
  listWorkflowsTool,
  listRunsTool,
  getRunTool,
  getRunLogTool,
  listReleasesTool,
  ...issueTools,
  ...pullRequestTools,
  ...codeTools,
  ...buildTools,
];
