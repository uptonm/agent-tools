import type { Connector } from "@agent-tools/internal";
import { connect, fields } from "./connect";
import { connection } from "./connection";
import { checkStatus } from "./operations/status";
import { archiveIssueTool } from "./tools/archive-issue";
import { attachLinkTool } from "./tools/attach-link";
import { commentOnIssueTool } from "./tools/comment-on-issue";
import { createDocumentTool } from "./tools/create-document";
import { createIssueTool } from "./tools/create-issue";
import { createLabelTool } from "./tools/create-label";
import { createProjectTool } from "./tools/create-project";
import { createProjectUpdateTool } from "./tools/create-project-update";
import { deleteDocumentTool } from "./tools/delete-document";
import { deleteIssueTool } from "./tools/delete-issue";
import { getDocumentTool } from "./tools/get-document";
import { getIssueTool } from "./tools/get-issue";
import { getProjectTool } from "./tools/get-project";
import { getSummaryTool } from "./tools/get-summary";
import { linkIssuesTool } from "./tools/link-issues";
import { listCommentsTool } from "./tools/list-comments";
import { listCyclesTool } from "./tools/list-cycles";
import { listDocumentsTool } from "./tools/list-documents";
import { listIssueHistoryTool } from "./tools/list-issue-history";
import { listIssuesTool } from "./tools/list-issues";
import { listLabelsTool } from "./tools/list-labels";
import { listMyIssuesTool } from "./tools/list-my-issues";
import { listPeopleTool } from "./tools/list-people";
import { listProjectUpdatesTool } from "./tools/list-project-updates";
import { listProjectsTool } from "./tools/list-projects";
import { listStatesTool } from "./tools/list-states";
import { listTeamsTool } from "./tools/list-teams";
import { restoreIssueTool } from "./tools/restore-issue";
import { searchIssuesTool } from "./tools/search-issues";
import { unlinkIssuesTool } from "./tools/unlink-issues";
import { updateCommentTool } from "./tools/update-comment";
import { updateDocumentTool } from "./tools/update-document";
import { updateIssueTool } from "./tools/update-issue";
import { updateProjectTool } from "./tools/update-project";

export const linear: Connector = {
  service: "linear",
  label: "Linear",
  about: "issues, tickets, projects and documents",
  cardText: "Issues, projects and comments.",
  group: "work",
  abilities: {
    look: [
      "Read issues, projects and documents",
      "See teams, people and cycles",
    ],
    change: [
      "Create, change and link issues",
      "Write comments and documents",
      "Create projects and post updates",
      "Archive and delete issues",
    ],
  },
  runsOn: "hosted",
  access: "allow",
  startOnAsk: [
    "linear_delete_issue",
    "linear_create_project_update",
    "linear_delete_document",
  ],
  fields,
  connection,
  api: () => import("./api"),
  tools: [
    getSummaryTool,
    listMyIssuesTool,
    listIssuesTool,
    searchIssuesTool,
    getIssueTool,
    listIssueHistoryTool,
    createIssueTool,
    updateIssueTool,
    archiveIssueTool,
    restoreIssueTool,
    deleteIssueTool,
    linkIssuesTool,
    unlinkIssuesTool,
    attachLinkTool,
    listCommentsTool,
    commentOnIssueTool,
    updateCommentTool,
    listProjectsTool,
    getProjectTool,
    createProjectTool,
    updateProjectTool,
    listProjectUpdatesTool,
    createProjectUpdateTool,
    listDocumentsTool,
    getDocumentTool,
    createDocumentTool,
    updateDocumentTool,
    deleteDocumentTool,
    listCyclesTool,
    listTeamsTool,
    listStatesTool,
    listLabelsTool,
    createLabelTool,
    listPeopleTool,
  ],
  status: async (context) => checkStatus(await connect(context)),
};
