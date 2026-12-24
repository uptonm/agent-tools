import type { Part, Tool } from "@agent-tools/internal";
import { buildTools } from "./tools/builds";
import { codeTools } from "./tools/code";
import { getIssueTool } from "./tools/get-issue";
import { getPrTool } from "./tools/get-pr";
import { getPrChecksTool } from "./tools/get-pr-checks";
import { getPrDiffTool } from "./tools/get-pr-diff";
import { getRepoTool } from "./tools/get-repo";
import { getRunTool } from "./tools/get-run";
import { getSummaryTool } from "./tools/get-summary";
import { issueTools } from "./tools/issues";
import { listIssuesTool } from "./tools/list-issues";
import { listPrsTool } from "./tools/list-prs";
import { listReleasesTool } from "./tools/list-releases";
import { listRunsTool } from "./tools/list-runs";
import { pullRequestTools } from "./tools/pull-requests";
import { searchCodeTool } from "./tools/search-code";

const lookTools: readonly Tool[] = [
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
];

/** Everything that looks is in the first one, which has the ID from before there were parts. */
export const parts: readonly [Part, ...Part[]] = [
  {
    id: "github",
    label: "Look",
    startsWith: "read",
    tools: lookTools,
  },
  {
    id: "github/issues",
    label: "Change issues",
    startsWith: "ask",
    tools: issueTools,
  },
  {
    id: "github/pull-requests",
    label: "Change pull requests",
    startsWith: "ask",
    tools: pullRequestTools,
  },
  {
    id: "github/code",
    label: "Change code",
    startsWith: "ask",
    tools: codeTools,
  },
  {
    id: "github/builds",
    label: "Run builds",
    startsWith: "ask",
    tools: buildTools,
  },
];
