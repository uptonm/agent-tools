import type { ToolEffect } from "@agent-tools/internal";
import type { ApiMethod } from "@agent-tools/internal/api";

// Independent of the generated OpenAPI catalog. Keep this small enough to
// review each change of identity, including changes to an existing tool.
const repo = "/repos/{owner}/{repo}";
const project = "/users/{username}/projectsV2";
const fields = `${project}/{project_number}/fields`;
const items = `${project}/{project_number}/items`;
const billing = "/users/{username}/settings/billing";
const entries = new Map<
  string,
  {
    method: ApiMethod;
    path: string;
    effect: ToolEffect;
    scopes: string;
    json: boolean;
  }
>();

function add(
  name: string,
  method: ApiMethod,
  path: string,
  effect: ToolEffect,
  scopes: string,
  json = false,
) {
  entries.set(
    `github_api_${name}`,
    Object.freeze({ method, path, effect, scopes, json }),
  );
}
add(
  "activity_list_repo_notifications_for_authenticated_user",
  "GET",
  `${repo}/notifications`,
  "read",
  "notifications",
);
add(
  "activity_mark_repo_notifications_as_read",
  "PUT",
  `${repo}/notifications`,
  "destructive",
  "notifications",
  true,
);
add(
  "activity_list_stargazers_for_repo",
  "GET",
  `${repo}/stargazers`,
  "read",
  "repo",
);
add(
  "activity_list_watchers_for_repo",
  "GET",
  `${repo}/subscribers`,
  "read",
  "repo",
);

add(
  "codespaces_create_with_pr_for_authenticated_user",
  "POST",
  `${repo}/pulls/{pull_number}/codespaces`,
  "write",
  "codespace",
  true,
);
add(
  "codespaces_create_with_repo_for_authenticated_user",
  "POST",
  `${repo}/codespaces`,
  "write",
  "codespace",
  true,
);
add(
  "codespaces_list_devcontainers_in_repository_for_authenticated_user",
  "GET",
  `${repo}/codespaces/devcontainers`,
  "read",
  "codespace",
);
add(
  "codespaces_list_in_repository_for_authenticated_user",
  "GET",
  `${repo}/codespaces`,
  "read",
  "codespace",
);
add(
  "codespaces_pre_flight_with_repo_for_authenticated_user",
  "GET",
  `${repo}/codespaces/new`,
  "read",
  "codespace",
);
add(
  "codespaces_repo_machines_for_authenticated_user",
  "GET",
  `${repo}/codespaces/machines`,
  "read",
  "codespace",
);

add("projects_add_field_for_user", "POST", fields, "write", "project", true);
add("projects_add_item_for_user", "POST", items, "write", "project", true);
add(
  "projects_create_view_for_user",
  "POST",
  "/users/{user_id}/projectsV2/{project_number}/views",
  "write",
  "project",
  true,
);
add(
  "projects_delete_item_for_user",
  "DELETE",
  `${items}/{item_id}`,
  "destructive",
  "project",
);
add(
  "projects_get_field_for_user",
  "GET",
  `${fields}/{field_id}`,
  "read",
  "project",
);
add(
  "projects_get_for_user",
  "GET",
  `${project}/{project_number}`,
  "read",
  "project",
);
add("projects_get_user_item", "GET", `${items}/{item_id}`, "read", "project");
add("projects_list_fields_for_user", "GET", fields, "read", "project");
add("projects_list_for_user", "GET", project, "read", "project");
add("projects_list_items_for_user", "GET", items, "read", "project");
add(
  "projects_list_view_items_for_user",
  "GET",
  `${project}/{project_number}/views/{view_number}/items`,
  "read",
  "project",
);
add(
  "projects_update_item_for_user",
  "PATCH",
  `${items}/{item_id}`,
  "destructive",
  "project",
  true,
);

for (const [suffix, route] of [
  ["org", "/orgs/{org}"],
  ["user", "/users/{username}"],
] as const) {
  const owner = suffix === "org" ? "organization" : "user";
  const list = `${route}/packages`;
  const pkg = `${list}/{package_type}/{package_name}`;
  const version = `${pkg}/versions/{package_version_id}`;
  add(
    `packages_list_docker_migration_conflicting_packages_for_${owner}`,
    "GET",
    `${route}/docker/conflicts`,
    "read",
    "read:packages",
  );
  add(
    `packages_list_packages_for_${owner}`,
    "GET",
    list,
    "read",
    "read:packages",
  );
  add(`packages_get_package_for_${owner}`, "GET", pkg, "read", "read:packages");
  add(
    `packages_get_package_version_for_${owner}`,
    "GET",
    version,
    "read",
    "read:packages",
  );
  add(
    `packages_get_all_package_versions_for_package_owned_by_${suffix}`,
    "GET",
    `${pkg}/versions`,
    "read",
    "read:packages",
  );
  for (const [kind, target] of [
    ["package", pkg],
    ["package_version", version],
  ] as const) {
    add(
      `packages_delete_${kind}_for_${suffix}`,
      "DELETE",
      target,
      "destructive",
      "read:packages, delete:packages",
    );
    add(
      `packages_restore_${kind}_for_${suffix}`,
      "POST",
      `${target}/restore`,
      "write",
      "read:packages, write:packages",
    );
  }
}
add(
  "billing_get_github_billing_ai_credit_usage_report_user",
  "GET",
  `${billing}/ai_credit/usage`,
  "read",
  "user",
);
add(
  "billing_get_github_billing_premium_request_usage_report_user",
  "GET",
  `${billing}/premium_request/usage`,
  "read",
  "user",
);
add(
  "billing_get_github_billing_usage_report_user",
  "GET",
  `${billing}/usage`,
  "read",
  "user",
);
add(
  "billing_get_github_billing_usage_summary_report_user",
  "GET",
  `${billing}/usage/summary`,
  "read",
  "user",
);

export const personalRoute = (name: string) => entries.get(name);
export const personalNames = Object.freeze([...entries.keys()]);
export const retiredImport =
  "GitHub retired Source Imports. No token or scope can enable this tool.";
export const isImport = (path: string) =>
  /^\/repos\/[^/]+\/[^/]+\/import(?:\/|$)/i.test(path);

// Also reserve the families independently of the allowlist. A missing row,
// renamed operation or direct send can never fall through to an App token.
export function reservedPath(path: string) {
  return (
    /^\/repos\/[^/]+\/[^/]+\/(?:notifications|stargazers|subscribers|(?:pulls\/[^/]+\/)?codespaces(?:\/(?:devcontainers|new|machines))?)\/?$/i.test(
      path,
    ) ||
    /^\/(?:users|orgs)\/[^/]+\/(?:packages|docker\/conflicts)(?:\/|$)/i.test(
      path,
    ) ||
    /^\/users\/[^/]+\/(?:projectsV2|settings\/billing)(?:\/|$)/i.test(path)
  );
}
