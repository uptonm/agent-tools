import type { ApiConfig, ApiGroup } from "@agent-tools/internal/api";

export const groups: readonly ApiGroup[] = [
  { name: "github/builds", label: "Builds", careful: "May go live" },
  { name: "github/caches", label: "Build caches" },
  {
    name: "github/build-values",
    label: "Values for builds",
    careful: "Can break a site",
  },
  {
    name: "github/runners",
    label: "Machines for builds",
    careful: "Changes who gets in",
  },
  { name: "github/checks", label: "Checks" },
  {
    name: "github/pulls",
    label: "Pull requests",
    careful: "Sends to other people",
  },
  {
    name: "github/issues",
    label: "Issues, comments and labels",
    careful: "Tells other people",
  },
  { name: "github/planning", label: "Milestones and sub-issues" },
  {
    name: "github/code",
    label: "Code, branches and tags",
    careful: "May go live",
  },
  {
    name: "github/repo-rules",
    label: "A repo's rules",
    careful: "Changes protection",
    mostIs: "ask",
    note: "No Allow here. These calls can turn off what protects main.",
  },
  {
    name: "github/releases",
    label: "Releases",
    careful: "May go live",
  },
  {
    name: "github/repo-access",
    label: "Who gets into a repo",
    careful: "Changes who gets in",
  },
  {
    name: "github/org-access",
    label: "Who gets into an organization",
    careful: "Changes who gets in",
  },
  { name: "github/new-repo", label: "Make a new repo" },
  { name: "github/repos", label: "Find and read repos" },
  {
    name: "github/repo-settings",
    label: "A repo's settings",
    careful: "Can break a site",
  },
  { name: "github/deployments", label: "Deployments and environments" },
  { name: "github/pages", label: "GitHub Pages", careful: "May go live" },
  { name: "github/traffic", label: "Numbers about a repo" },
  { name: "github/advisories", label: "Packages with known problems" },
  { name: "github/scanning", label: "Problems in the code, and leaked keys" },
  { name: "github/security", label: "Security reports and the list of parts" },
  { name: "github/search", label: "Search" },
  {
    name: "github/auto-merge",
    label: "Merging by GitHub's own agent",
    careful: "May go live",
  },
  { name: "github/copilot", label: "GitHub's own agents" },
  {
    name: "github/codespaces",
    label: "Codespaces",
    careful: "Can cost money",
  },
  { name: "github/packages", label: "Packages" },
  { name: "github/projects", label: "Projects and their issues" },
  { name: "github/gists", label: "Gists" },
  { name: "github/activity", label: "Stars, thumbs, notifications" },
  { name: "github/repo-activity", label: "Repository commit activity" },
  { name: "github/account", label: "His own account" },
  { name: "github/billing", label: "Costs" },
  {
    name: "github/orgs",
    label: "Organizations and teams",
    careful: "Changes who gets in",
  },
  { name: "github/app", label: "The App itself" },
  { name: "github/meta", label: "Small helpers" },
];

export const group: ApiConfig["group"] = ({ method, path }) => {
  if (/^\/orgs\/[^/]+\/repos$/.test(path))
    return method === "GET" ? "github/repos" : "github/new-repo";
  if (
    method !== "GET" &&
    /^\/orgs\/[^/]+\/(?:actions|agents|codespaces|dependabot)\/(?:secrets|variables)(?:\/|$)/.test(
      path,
    )
  )
    return "github/org-access";
  if (/\/teams\/[^/]+\/repos$/.test(path)) return "github/repos";
  if (/\/repos\/[^/]+\/[^/]+\/(?:notifications|subscription)$/.test(path))
    return "github/activity";
  if (/\/repos\/[^/]+\/[^/]+\/activity$/.test(path))
    return "github/repo-activity";
  if (/\/stacks(?:\/|$)/.test(path)) return "github/pulls";
  if (/\/issue-types(?:\/|$)/.test(path)) return "github/issues";
  if (/\/planning-statuses(?:\/|$)/.test(path)) return "github/planning";
  if (
    path.startsWith("/app") ||
    path.startsWith("/applications") ||
    path.startsWith("/installation") ||
    path.startsWith("/marketplace_listing") ||
    path.includes("/installation")
  )
    return "github/app";
  if (
    /\/actions\/permissions(?:\/|$)|\/code-security(?:\/|-)|\/immutable-releases(?:\/|$)|\/push-protection-bypasses(?:\/|$)/.test(
      path,
    ) ||
    (method !== "GET" &&
      /\/environments\/[^/]+(?:$|\/deployment[_-](?:branch[_-]policies|protection[_-]rules)(?:\/|$))/.test(
        path,
      )) ||
    path
      .split("/")
      .some((part) =>
        ["rulesets", "rules", "protection"].includes(part.toLowerCase()),
      )
  )
    return "github/repo-rules";
  if (
    /^\/orgs\/[^/]+\/(?:blocks|members(?:hips)?|outside_collaborators|public_members|invitations|failed_invitations|organization-roles|private-registries|security-managers|teams)(?:\/|$)/.test(
      path,
    )
  )
    return "github/org-access";
  if (
    /\/repos\/[^/]+\/[^/]+(?:\/(?:collaborators|invitations|keys|teams)(?:\/|$)|\/actions\/runners\/[^/]+\/(?:labels|groups)(?:\/|$))/.test(
      path,
    ) ||
    (method === "PATCH" && /^\/repos\/[^/]+\/[^/]+$/.test(path))
  )
    return "github/repo-access";
  if (
    (method === "POST" || method === "PUT") &&
    /^\/repos\/[^/]+\/[^/]+\/pages$/.test(path)
  )
    return "github/repo-access";
  if (/\/(?:actions\/)?(?:secrets|variables)(?:\/|$)/.test(path))
    return "github/build-values";
  if (
    /\/(?:actions\/)?(?:runners|hosted-runners|permissions)(?:\/|$)/.test(path)
  )
    return "github/runners";
  if (path.includes("/actions/caches") || path.includes("/actions/cache"))
    return "github/caches";
  if (
    method === "PUT" &&
    /\/actions\/workflows\/[^/]+\/(?:enable|disable)$/.test(path)
  )
    return "github/repo-settings";
  if (path.includes("/actions") || path.includes("/check-suites"))
    return "github/builds";
  if (
    path.includes("/check-runs") ||
    (path.includes("/commits/") && path.includes("/check"))
  )
    return "github/checks";
  if (path.includes("/pulls") || path.includes("/agent-merge"))
    return path.includes("/agent-merge") ? "github/auto-merge" : "github/pulls";
  if (
    path.includes("/issues") ||
    path.includes("/labels") ||
    path.includes("/comments") ||
    path.includes("/assignees")
  )
    return "github/issues";
  if (
    path.includes("/milestones") ||
    path.includes("/sub_issues") ||
    path.includes("/dependencies")
  )
    return "github/planning";
  if (path.includes("/releases")) return "github/releases";
  if (path.includes("/pages")) return "github/pages";
  if (path.includes("/deployments") || path.includes("/environments"))
    return "github/deployments";
  if (
    path.includes("/collaborators") ||
    path.includes("/invitations") ||
    path.includes("/keys") ||
    path.includes("/hooks") ||
    (path.includes("/teams") && path.includes("/repos/"))
  )
    return "github/repo-access";
  if (path.includes("/traffic") || path.includes("/stats"))
    return "github/traffic";
  if (path.includes("/dependabot") || path.includes("/vulnerability"))
    return "github/advisories";
  if (
    path.includes("/code-scanning") ||
    path.includes("/secret-scanning") ||
    path.includes("/code-quality")
  )
    return "github/scanning";
  if (
    path.includes("/security-advisories") ||
    path.includes("/dependency-graph") ||
    path.includes("/attestations") ||
    path.startsWith("/advisories")
  )
    return "github/security";
  if (path.startsWith("/search")) return "github/search";
  if (
    path.includes("/copilot") ||
    path.includes("/agents") ||
    path.startsWith("/agents")
  )
    return "github/copilot";
  if (path.includes("/codespaces") || path.startsWith("/user/codespaces"))
    return "github/codespaces";
  if (path.includes("/packages") || path.includes("/docker"))
    return "github/packages";
  if (path.includes("/projects")) return "github/projects";
  if (path.startsWith("/gists") || path.includes("/gists"))
    return "github/gists";
  if (
    path.startsWith("/notifications") ||
    path.includes("/reactions") ||
    path.includes("/stargazers") ||
    path.includes("/subscribers") ||
    path.startsWith("/user/starred") ||
    path.startsWith("/user/subscriptions") ||
    path.includes("/watching")
  )
    return "github/activity";
  if (path.startsWith("/user") || path.startsWith("/users"))
    return "github/account";
  if (path.includes("/billing") || path.includes("/settings/billing"))
    return "github/billing";
  if (
    path.startsWith("/orgs") ||
    path.startsWith("/organizations") ||
    path.startsWith("/teams") ||
    path.startsWith("/enterprises")
  )
    return "github/orgs";
  if (
    path.includes("/contents") ||
    path.includes("/git/") ||
    path.includes("/branches") ||
    path.includes("/tags") ||
    path.includes("/commits") ||
    path.includes("/compare") ||
    path.includes("/readme") ||
    path.includes("/tarball") ||
    path.includes("/zipball") ||
    path.includes("/forks") ||
    path.includes("/merges")
  )
    return "github/code";
  if (
    path === "/user/repos" ||
    path === "/orgs/{org}/repos" ||
    path === "/repositories" ||
    path.startsWith("/orgs/{org}/repos") ||
    path === "/repos/{owner}/{repo}"
  )
    return path === "/user/repos" || path.startsWith("/orgs/{org}/repos")
      ? "github/new-repo"
      : "github/repos";
  if (path.startsWith("/repos/")) return "github/repo-settings";
  if (
    path === "/" ||
    path.startsWith("/meta") ||
    path.startsWith("/emojis") ||
    path.startsWith("/gitignore") ||
    path.startsWith("/licenses") ||
    path.startsWith("/markdown") ||
    path.startsWith("/octocat") ||
    path.startsWith("/rate_limit") ||
    path.startsWith("/zen") ||
    path.startsWith("/feeds") ||
    path.startsWith("/versions") ||
    path.startsWith("/codes_of_conduct") ||
    path.startsWith("/networks") ||
    path.startsWith("/events") ||
    path.startsWith("/credentials") ||
    path.startsWith("/classrooms") ||
    path.startsWith("/assignments")
  )
    return "github/meta";
  throw new Error(`No GitHub group for ${path}.`);
};
