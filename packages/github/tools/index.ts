import type { Tool } from "@agent-tools/internal";
import { buildTools } from "./builds";
import { codeTools } from "./code";
import { getIssueTool } from "./get-issue";
import { getPrTool } from "./get-pr";
import { getPrChecksTool } from "./get-pr-checks";
import { getPrDiffTool } from "./get-pr-diff";
import { getRepoTool } from "./get-repo";
import { getRunTool } from "./get-run";
import { getSummaryTool } from "./get-summary";
import { issueTools } from "./issues";
import { listIssuesTool } from "./list-issues";
import { listPrsTool } from "./list-prs";
import { listReleasesTool } from "./list-releases";
import { listRunsTool } from "./list-runs";
import { pullRequestTools } from "./pull-requests";
import { searchCodeTool } from "./search-code";

export const tools: readonly Tool[] = [
  getSummaryTool,
  getRepoTool,
  listPrsTool,
  getPrTool,
  getPrChecksTool,
  getPrDiffTool,
  listRunsTool,
  getRunTool,
  listIssuesTool,
  getIssueTool,
  listReleasesTool,
  searchCodeTool,
  ...issueTools,
  ...pullRequestTools,
  ...codeTools,
  ...buildTools,
];
