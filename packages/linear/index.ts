import type { Connector } from "@agent-tools/internal";
import { connect, fields } from "./connect";
import { connection } from "./connection";
import { checkStatus } from "./operations/status";
import { commentOnIssueTool } from "./tools/comment-on-issue";
import { createIssueTool } from "./tools/create-issue";
import { getIssueTool } from "./tools/get-issue";
import { getProjectTool } from "./tools/get-project";
import { getSummaryTool } from "./tools/get-summary";
import { listCyclesTool } from "./tools/list-cycles";
import { listIssuesTool } from "./tools/list-issues";
import { listMyIssuesTool } from "./tools/list-my-issues";
import { listProjectsTool } from "./tools/list-projects";
import { listTeamsTool } from "./tools/list-teams";
import { searchIssuesTool } from "./tools/search-issues";
import { updateIssueTool } from "./tools/update-issue";
import { updateProjectTool } from "./tools/update-project";

export const linear: Connector = {
  service: "linear",
  label: "Linear",
  about: "issues, tickets and projects",
  cardText: "Issues, projects and comments.",
  group: "work",
  abilities: {
    look: ["Read issues, projects and comments", "See teams and cycles"],
    change: ["Create and update issues", "Write comments", "Update projects"],
  },
  runsOn: "hosted",
  access: "allow",
  fields,
  connection,
  tools: [
    getSummaryTool,
    listMyIssuesTool,
    listIssuesTool,
    searchIssuesTool,
    getIssueTool,
    createIssueTool,
    updateIssueTool,
    commentOnIssueTool,
    listProjectsTool,
    getProjectTool,
    updateProjectTool,
    listCyclesTool,
    listTeamsTool,
  ],
  status: async (context) => checkStatus(await connect(context)),
};
