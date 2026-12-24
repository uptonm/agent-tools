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
  "vercel projects list": { tool: "vercel_list_projects" },
  "vercel projects get": { tool: "vercel_get_project" },
  "vercel deployments list": {
    tool: "vercel_list_deployments",
    note: "Also knows Vercel's newer state, blocked.",
  },
  "vercel deployments get": { tool: "vercel_get_deployment" },
  "vercel deployments events": { tool: "vercel_list_deployment_events" },
  "vercel domains list": { tool: "vercel_list_domains" },
  "vercel domains get": {
    tool: "vercel_get_domain",
    note: "Vercel's docs no longer list nameservers and DNS records, so they're left out when missing. home showed empty lists.",
  },
  "discord list-channels": { tool: "discord_list_channels" },
  "discord get-messages": { tool: "discord_get_messages" },
  "discord send-message": {
    tool: "discord_send_message",
    note: "Needs confirmation. @everyone, @here and roles notify nobody unless `allowMassMentions` is set.",
  },
};

const REPLACED_BY_KEY_STORE =
  "It synced home's own settings between machines. Every machine now uses the settings saved on the Connectors page.";

/** The commands that won't get a tool, and why. */
export const NOT_PORTED: Record<string, string> = {
  "vercel config push": REPLACED_BY_KEY_STORE,
  "vercel config pull": REPLACED_BY_KEY_STORE,
  "vercel config diff": REPLACED_BY_KEY_STORE,
};
