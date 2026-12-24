/**
 * Which tool covers each of home's commands. Add a line when you port one.
 * `note` says what the tool does differently on purpose.
 */
export const PORTED: Record<string, { tool: string; note?: string }> = {
  "linear issues list": {
    tool: "linear_list_issues",
    note: "An unknown state or project is refused. home returned an empty list.",
  },
  "linear issues get": { tool: "linear_get_issue" },
  "linear issues search": { tool: "linear_search_issues" },
  "linear issues create": { tool: "linear_create_issue" },
  "linear issues update": {
    tool: "linear_update_issue",
    note: "Destructive, because it replaces text. MCP only calls a change safe if it just adds.",
  },
  "linear issues comment": { tool: "linear_comment_on_issue" },
  "linear projects list": { tool: "linear_list_projects" },
  "linear projects get": { tool: "linear_get_project" },
  "linear projects update": {
    tool: "linear_update_project",
    note: "Destructive, for the same reason as linear_update_issue.",
  },
  "linear cycles list": { tool: "linear_list_cycles" },
  "linear teams list": { tool: "linear_list_teams" },
  "linear my-work list": {
    tool: "linear_list_my_issues",
    note: 'home\'s order is `order: "actionable"`. The default stays most recently updated first.',
  },
  "linear summary": {
    tool: "linear_get_summary",
    note: "Issues closed as duplicates no longer count as blockers.",
  },
};
