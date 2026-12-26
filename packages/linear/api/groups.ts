import type { ApiConfig, ApiGroup } from "@agent-tools/internal/api";

export const groups: readonly ApiGroup[] = [
  { name: "linear/issues", label: "Issues", careful: "Changes issues" },
  {
    name: "linear/comments",
    label: "Comments",
    careful: "Sends to other people",
  },
  {
    name: "linear/projects",
    label: "Projects",
    careful: "Sends to other people",
  },
  {
    name: "linear/documents",
    label: "Documents",
    careful: "Changes documents",
  },
  { name: "linear/cycles", label: "Cycles", careful: "Changes cycles" },
  { name: "linear/teams", label: "Teams", careful: "Changes teams" },
  {
    name: "linear/people",
    label: "People",
    careful: "Changes who gets in",
  },
  {
    name: "linear/access",
    label: "Sharing and invitations",
    careful: "Changes who gets in",
  },
  { name: "linear/labels", label: "Labels", careful: "Changes labels" },
  {
    name: "linear/attachments",
    label: "Attachments and files",
    careful: "Changes attachments",
  },
  {
    name: "linear/webhooks",
    label: "Webhooks",
    careful: "Makes a key",
  },
  {
    name: "linear/integrations",
    label: "Integrations",
    careful: "Changes who gets in",
  },
  {
    name: "linear/oauth",
    label: "OAuth applications",
    careful: "Makes a key",
  },
  {
    name: "linear/admin",
    label: "Workspace administration",
    careful: "Changes who gets in",
    note: "Can change the whole workspace.",
  },
  { name: "linear/releases", label: "Releases", careful: "Changes releases" },
  {
    name: "linear/customers",
    label: "Customers",
    careful: "Changes customers",
  },
  {
    name: "linear/initiatives",
    label: "Initiatives and roadmaps",
    careful: "Changes initiatives",
  },
  {
    name: "linear/notifications",
    label: "Notifications",
    careful: "Changes notifications",
  },
  {
    name: "linear/agent",
    label: "Agent sessions",
    careful: "Changes agent sessions",
  },
  { name: "linear/search", label: "Search" },
  {
    name: "linear/other",
    label: "Other Linear calls",
    careful: "Changes Linear data",
  },
];

const accessMutations = new Set([
  "customViewCreate",
  "customViewUpdate",
  "documentUpdateGeneralAccess",
  "documentUpdateWorkspaceAccess",
  "initiativeUpdate",
  "issueBatchUpdate",
  "projectMilestoneMove",
  "teamMembershipCreate",
  "teamMembershipDelete",
  "teamUpdate",
]);

const rules: [RegExp, string][] = [
  [/^createCsvExportReport$/, "linear/admin"],
  [
    /^(?:(?:issue|document)(?:share|unshare)|(?:resend)?organizationInvite)/i,
    "linear/access",
  ],
  [/^(?:issue|issues|searchIssues|workflowState)/i, "linear/issues"],
  [/^comment/i, "linear/comments"],
  [/^project/i, "linear/projects"],
  [/^document/i, "linear/documents"],
  [/^cycle/i, "linear/cycles"],
  [/^(?:team|teams|administrableTeams)/i, "linear/teams"],
  [/^(?:user|users|viewer)/i, "linear/people"],
  [/^(?:issueLabel|projectLabel|initiativeLabel)/i, "linear/labels"],
  [
    /^(?:attachment|fileUpload|imageUpload|importFileUpload)/i,
    "linear/attachments",
  ],
  [/^webhook/i, "linear/webhooks"],
  [/^integration/i, "linear/integrations"],
  [/^oauth/i, "linear/oauth"],
  [/^(?:organization|audit|saml|scim|workspace|emailIntake)/i, "linear/admin"],
  [/^release/i, "linear/releases"],
  [/^customer/i, "linear/customers"],
  [/^(?:initiative|roadmap)/i, "linear/initiatives"],
  [/^(?:notification|inbox|pushSubscription)/i, "linear/notifications"],
  [/^agent/i, "linear/agent"],
  [/search/i, "linear/search"],
];

export const group: ApiConfig["group"] = ({ path }) => {
  const name = path.split("/").filter(Boolean).at(-1) ?? "";
  if (path.startsWith("/mutation/") && accessMutations.has(name))
    return "linear/access";
  for (const [pattern, group] of rules) {
    if (pattern.test(name)) return group;
  }
  return "linear/other";
};
