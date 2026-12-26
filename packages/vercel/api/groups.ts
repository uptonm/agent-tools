import type { ApiConfig, ApiGroup } from "@agent-tools/internal/api";

export const groups: readonly ApiGroup[] = [
  { name: "vercel/logs", label: "Logs of the live site" },
  { name: "vercel/observability", label: "Errors, speed and traces" },
  {
    name: "vercel/deployments",
    label: "Deployments",
    careful: "May go live",
  },
  {
    name: "vercel/going-live",
    label: "Take live and roll back",
    careful: "May go live",
  },
  { name: "vercel/rolling-release", label: "Going live in steps" },
  { name: "vercel/checks", label: "Checks before going live" },
  {
    name: "vercel/environment",
    label: "Values that a live site reads",
    careful: "Can break a site",
  },
  {
    name: "vercel/shared-environment",
    label: "Shared variables",
    careful: "Can break a site",
  },
  {
    name: "vercel/preview-keys",
    label: "Ways past the lock on previews",
    careful: "Makes a key",
  },
  {
    name: "vercel/project-domains",
    label: "Domains of a project",
    careful: "Changes a live address",
  },
  {
    name: "vercel/projects",
    label: "Projects",
    careful: "Can break a site",
  },
  {
    name: "vercel/domains",
    label: "Domains of the team, and DNS",
    careful: "Changes a live address",
  },
  {
    name: "vercel/buying-domains",
    label: "Buying domains",
    careful: "Can cost money",
  },
  { name: "vercel/billing", label: "Costs" },
  {
    name: "vercel/credits",
    label: "Buying credit",
    careful: "Can cost money",
  },
  { name: "vercel/analytics", label: "Visitors" },
  { name: "vercel/cache", label: "Clearing the cache" },
  {
    name: "vercel/routes",
    label: "Redirects and routes",
    careful: "Changes a live address",
  },
  {
    name: "vercel/firewall",
    label: "Protection from attacks",
    careful: "Changes protection",
  },
  { name: "vercel/drains", label: "Sending logs and events elsewhere" },
  {
    name: "vercel/live-settings",
    label: "Settings that sites read live",
    careful: "Can break a site",
  },
  { name: "vercel/storage", label: "Files and databases" },
  {
    name: "vercel/sandboxes",
    label: "Computers in the cloud",
    careful: "Can cost money",
  },
  { name: "vercel/sandbox-outputs", label: "Sandbox files and command output" },
  { name: "vercel/builds", label: "Builds and tests by Vercel" },
  { name: "vercel/build-logs", label: "Logs of builds and tests" },
  {
    name: "vercel/ai",
    label: "AI through Vercel",
    careful: "Can cost money",
  },
  {
    name: "vercel/ai-rules",
    label: "Rules for AI through Vercel",
    careful: "Changes protection",
    mostIs: "ask",
    note: "No Allow here. These calls can turn off what protects the AI gateway.",
  },
  {
    name: "vercel/marketplace",
    label: "Other services through Vercel",
    careful: "Makes a key",
  },
  {
    name: "vercel/access",
    label: "People and teams",
    careful: "Changes who gets in",
  },
  { name: "vercel/enterprise", label: "For large companies" },
  { name: "vercel/flags", label: "Feature flags" },
  { name: "vercel/kms", label: "Signing keys" },
  { name: "vercel/connect", label: "Connect" },
  { name: "vercel/keys", label: "Keys", careful: "Makes a key" },
  { name: "vercel/account", label: "The account" },
];

const TAGS: Readonly<Record<string, string>> = {
  logs: "vercel/logs",
  observability: "vercel/observability",
  deployments: "vercel/deployments",
  "rolling-release": "vercel/rolling-release",
  checks: "vercel/checks",
  "checks-v2": "vercel/checks",
  environment: "vercel/environment",
  domains: "vercel/domains",
  "domains-registrar": "vercel/buying-domains",
  dns: "vercel/domains",
  aliases: "vercel/domains",
  certs: "vercel/domains",
  projects: "vercel/projects",
  "project-routes": "vercel/routes",
  "bulk-redirects": "vercel/routes",
  security: "vercel/firewall",
  perimeters: "vercel/firewall",
  logDrains: "vercel/drains",
  drains: "vercel/drains",
  "edge-cache": "vercel/cache",
  "web-analytics": "vercel/analytics",
  billing: "vercel/billing",
  sandboxes: "vercel/sandboxes",
  drives: "vercel/storage",
  storage: "vercel/storage",
  artifacts: "vercel/storage",
  vcr: "vercel/builds",
  "vercel-ci": "vercel/builds",
  "ai-gateway": "vercel/ai",
  marketplace: "vercel/marketplace",
  integrations: "vercel/marketplace",
  teams: "vercel/access",
  "access-groups": "vercel/access",
  projectMembers: "vercel/access",
  organizations: "vercel/access",
  networking: "vercel/enterprise",
  "static-ips": "vercel/enterprise",
  microfrontends: "vercel/enterprise",
  "feature-flags": "vercel/flags",
  kms: "vercel/kms",
  connect: "vercel/connect",
  authentication: "vercel/keys",
  user: "vercel/account",
  "global-config": "vercel/live-settings",
  daemons: "vercel/sandboxes",
  webhooks: "vercel/marketplace",
};

export const group: ApiConfig["group"] = ({ path }, tags) => {
  if (/\/sandboxes\/.+\/(?:logs|read)$/.test(path))
    return "vercel/sandbox-outputs";
  if (
    /^\/v1\/vercel-ci\/.*(?:\/logs|\/task-logs)$/.test(path) ||
    path === "/v1/vercel-ci/log-search"
  )
    return "vercel/build-logs";
  if (/\/(?:members|access-groups|shared-connect-links)(?:\/|$)/.test(path))
    return "vercel/access";
  if (
    /\/(?:firewall|perimeters|page-integrity|attack-mode|trusted-sources)(?:\/|$)/.test(
      path,
    )
  )
    return "vercel/firewall";
  if (
    path
      .split("/")
      .some((part) =>
        ["rulesets", "rules", "protection"].includes(part.toLowerCase()),
      )
  )
    return "vercel/ai-rules";
  if (path.includes("/env") || path.startsWith("/v1/env"))
    return path.startsWith("/v1/env")
      ? "vercel/shared-environment"
      : "vercel/environment";
  if (/\/(?:promote|rollback|pause|unpause)(?:\/|$)/.test(path))
    return "vercel/going-live";
  if (path.includes("/domains") && path.includes("/projects/"))
    return "vercel/project-domains";
  if (/\/(?:protection-bypass|password-protection|sso-protection)/.test(path))
    return "vercel/preview-keys";
  if (path.includes("/billing/buy") || path.includes("/credits"))
    return "vercel/credits";
  if (
    /\/(?:token|tokens|api-keys|sdk-keys)(?:\/|$)/.test(path) ||
    path.includes("/kms/")
  )
    return path.includes("/kms/") ? "vercel/kms" : "vercel/keys";
  for (const tag of tags) {
    const named = TAGS[tag];
    if (named) return named;
  }
  if (path.startsWith("/v1/registrar") || path.includes("/registrar/"))
    return "vercel/buying-domains";
  if (path.includes("/speed-insights") || path.includes("/insights"))
    return "vercel/observability";
  if (path.startsWith("/domains")) return "vercel/domains";
  if (path === "/v1/api-keys") return "vercel/keys";
  throw new Error(`No Vercel group for ${path}.`);
};
