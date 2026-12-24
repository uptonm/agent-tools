import type { Connector } from "@agent-tools/internal";
import { connect, fields } from "./connect";
import { connection } from "./connection";
import { checkStatus } from "./operations/status";
import { getIssueTool } from "./tools/get-issue";
import { getPrTool } from "./tools/get-pr";
import { getPrChecksTool } from "./tools/get-pr-checks";
import { getPrDiffTool } from "./tools/get-pr-diff";
import { getRepoTool } from "./tools/get-repo";
import { getRunTool } from "./tools/get-run";
import { getSummaryTool } from "./tools/get-summary";
import { listIssuesTool } from "./tools/list-issues";
import { listPrsTool } from "./tools/list-prs";
import { listReleasesTool } from "./tools/list-releases";
import { listRunsTool } from "./tools/list-runs";
import { searchCodeTool } from "./tools/search-code";

export { readRelease } from "./operations/release-files";

export const github: Connector = {
  service: "github",
  label: "GitHub",
  about: "repositories, pull requests, issues and builds",
  cardText: "Repos, pull requests and issues.",
  group: "work",
  abilities: {
    look: [
      "Read pull requests and issues",
      "See builds and releases",
      "Search code",
    ],
    change: [],
  },
  runsOn: "hosted",
  access: "read",
  fields,
  connection,
  tools: [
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
  ],
  status: async (context) => checkStatus(await connect(context)),
};
