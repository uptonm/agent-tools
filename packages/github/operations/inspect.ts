import {
  type ConnectorGrant,
  type ConnectorInspection,
  pathPart,
} from "@agent-tools/internal";
import type { GithubContext } from "../connect";
import { isGranted, labelOf, TO_LOOK } from "../permissions";

const READS = {
  metadata: ["list_repos", "get_repo", "get_summary"],
  contents: [
    "get_repo",
    "list_branches",
    "list_tags",
    "list_commits",
    "get_commit",
    "list_files",
    "get_file",
    "search_code",
    "list_releases",
  ],
  pull_requests: [
    "list_prs",
    "get_pr",
    "get_pr_checks",
    "list_pr_files",
    "get_pr_diff",
    "list_pr_reviews",
    "list_pr_threads",
    "get_summary",
  ],
  issues: ["list_issues", "get_issue", "list_comments", "list_labels"],
  actions: [
    "list_workflows",
    "list_runs",
    "get_run",
    "get_run_log",
    "get_summary",
  ],
  checks: ["get_pr_checks", "get_summary"],
  statuses: ["get_pr_checks", "get_summary"],
};

const WRITES = {
  contents: [
    "write_file",
    "write_file_to_default_branch",
    "create_branch",
    "delete_branch",
    "create_release",
    "merge_pr",
  ],
  pull_requests: ["create_pr", "update_pr", "review_pr", "comment_on_pr"],
  issues: [
    "create_issue",
    "update_issue",
    "assign_issue",
    "label_issue",
    "comment_on_issue",
  ],
  actions: ["start_workflow", "rerun_workflow", "cancel_workflow"],
  // This only applies to changes to workflow files.
  workflows: [],
};

export async function inspectInstallation(
  { client }: GithubContext,
  enabledApiTools: ReadonlySet<string>,
): Promise<ConnectorInspection> {
  const { id, app_slug, account, permissions } = await client.getInstallation();
  const required = new Map<
    string,
    { level: "read" | "write"; used: Set<string>; blocked: Set<string> }
  >();
  function needs(
    permission: string,
    level: "read" | "write",
    tools: readonly string[],
  ) {
    const grant = required.get(permission) ?? {
      level,
      used: new Set<string>(),
      blocked: new Set<string>(),
    };
    if (level === "write") grant.level = level;
    for (const tool of tools) grant.used.add(tool);
    if (!isGranted(`${permission}=${level}`, permissions)) {
      for (const tool of tools) grant.blocked.add(tool);
    }
    required.set(permission, grant);
  }
  for (const permission of Object.keys(TO_LOOK)) {
    const tools = READS[permission as keyof typeof READS] ?? [];
    needs(
      permission,
      "read",
      tools.map((tool) => `github_${tool}`),
    );
  }
  for (const [permission, tools] of Object.entries(WRITES)) {
    needs(
      permission,
      "write",
      tools.map((tool) => `github_${tool}`),
    );
  }
  if (enabledApiTools.size > 0) {
    const [{ api }, { authentication }, { permissionsForCall }] =
      await Promise.all([
        import("../api"),
        import("../api/auth"),
        import("../api/send"),
      ]);
    for (const call of api.calls) {
      if (
        !enabledApiTools.has(call.name) ||
        authentication(call) !== "GitHub App installation"
      )
        continue;
      for (const [permission, level] of Object.entries(
        permissionsForCall(call),
      )) {
        if (level === "read" || level === "write")
          needs(permission, level, [call.name]);
      }
    }
  }
  const grants: ConnectorGrant[] = Array.from(
    required,
    ([permission, { level, used, blocked }]) => {
      const granted = isGranted(`${permission}=${level}`, permissions);
      return {
        label: labelOf(permission),
        level: level === "read" ? "read" : "read and write",
        granted,
        tools: [...(granted ? used : blocked)],
        ...(permission === "workflows" && {
          purpose: "Change files under .github/workflows",
        }),
      };
    },
  );
  // GitHub approves the App's pending permissions as a bundle. Its configured
  // grants are separate from both the installation's grants and our tool needs.
  const missing = [...required].filter(
    ([name, { level }]) => !isGranted(`${name}=${level}`, permissions),
  );
  const configured =
    missing.length > 0 &&
    (await client.getAppPermissions().catch(() => undefined));
  const approvalGrants = configured
    ? Object.entries(configured)
        .filter(
          ([name, level]) =>
            level !== "none" && !isGranted(`${name}=${level}`, permissions),
        )
        .map(([name, level]) => ({
          label: labelOf(name),
          level: level === "write" ? "read and write" : level,
        }))
    : undefined;
  return {
    facts: {
      account: account?.login ?? null,
      app: app_slug,
      repos: `${client.countOn() || "None"} on`,
    },
    grants,
    ...(approvalGrants && {
      approvalPage: `https://github.com${account?.type === "Organization" ? `/organizations/${pathPart(account.login)}` : ""}/settings/installations/${id}`,
      approvalGrants,
      canApproveAll: missing.every(([name, { level }]) =>
        isGranted(`${name}=${level}`, configured || {}),
      ),
    }),
  };
}
