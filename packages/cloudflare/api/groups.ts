import type { ApiConfig, ApiGroup } from "@agent-tools/internal/api";

export const groups: readonly ApiGroup[] = [
  {
    name: "cloudflare/dns",
    label: "DNS",
    careful: "Changes a live address",
  },
  { name: "cloudflare/domains", label: "Domains" },
  {
    name: "cloudflare/buying-domains",
    label: "Buying domains",
    careful: "Can cost money",
  },
  {
    name: "cloudflare/tunnels",
    label: "Tunnels",
    careful: "Opens your network",
  },
  {
    name: "cloudflare/access",
    label: "Access: who may open an address",
    careful: "Changes who gets in",
  },
  {
    name: "cloudflare/money",
    label: "Money",
    careful: "Can cost money",
    mostIs: "ask",
    note: "No Allow here. These calls include rules that can change what a site charges.",
  },
  {
    name: "cloudflare/site",
    label: "How a site is served",
    careful: "Can break a site",
    mostIs: "ask",
    note: "No Allow here. These calls include rules that can take a site offline.",
  },
  {
    name: "cloudflare/rules",
    label: "Redirects and other rules",
    careful: "Changes a live address",
    mostIs: "ask",
    note: "No Allow here. These calls can turn off what protects a site.",
  },
  { name: "cloudflare/certificates", label: "Certificates" },
  {
    name: "cloudflare/protection",
    label: "Protection from attacks",
    careful: "Changes protection",
    mostIs: "ask",
    note: "No Allow here. These calls can turn off what protects a site.",
  },
  {
    name: "cloudflare/turnstile",
    label: "Test whether somebody is human",
  },
  {
    name: "cloudflare/devices",
    label: "Protecting a company's devices",
    mostIs: "ask",
    note: "No Allow here. These calls include rules that can cut devices off.",
  },
  {
    name: "cloudflare/mail",
    label: "Mail and message content",
    careful: "Changes where mail goes",
    mostIs: "ask",
    note: "No Allow here. These calls include rules that decide where mail goes.",
  },
  {
    name: "cloudflare/workers",
    label: "Workers: small programs at Cloudflare",
    careful: "May go live",
    mostIs: "ask",
    note: "No Allow here. These calls include rules that can change what runs live.",
  },
  { name: "cloudflare/pages", label: "Pages", careful: "May go live" },
  {
    name: "cloudflare/storage",
    label: "Files, databases and queues",
  },
  { name: "cloudflare/keys", label: "Keys and secrets" },
  { name: "cloudflare/ai", label: "AI", careful: "Can cost money" },
  {
    name: "cloudflare/browser",
    label: "A browser at Cloudflare, and checks of addresses",
  },
  {
    name: "cloudflare/media",
    label: "Video, pictures and calls",
    careful: "Can cost money",
  },
  {
    name: "cloudflare/logs",
    label: "Traffic, logs and analytics queries",
    mostIs: "ask",
    note: "No Allow here. These calls include rules that decide what is logged.",
  },
  { name: "cloudflare/alerts", label: "Alerts and health checks" },
  {
    name: "cloudflare/load-balancing",
    label: "Several servers for one address",
    careful: "Can cost money",
    mostIs: "ask",
    note: "No Allow here. These calls include rules that can change where visitors go.",
  },
  {
    name: "cloudflare/networks",
    label: "Networks of big companies",
    mostIs: "ask",
    note: "No Allow here. These calls include rules that can take a network offline.",
  },
  {
    name: "cloudflare/people",
    label: "People and rights",
    careful: "Changes who gets in",
  },
  { name: "cloudflare/account", label: "The account" },
  {
    name: "cloudflare/attackers",
    label: "Attackers and dangerous addresses",
    mostIs: "ask",
    note: "No Allow here. These calls include rules that decide what is blocked.",
  },
  {
    name: "cloudflare/radar",
    label: "Numbers about the whole internet",
  },
  { name: "cloudflare/audit", label: "Who changed what" },
  { name: "cloudflare/request-tracer", label: "How a request is treated" },
  { name: "cloudflare/other", label: "Everything else" },
];

const DNS = new Set([
  "dns_records",
  "dns_settings",
  "dnssec",
  "dns_analytics",
  "secondary_dns",
  "dns_firewall",
]);
const BUY = new Set(["registrar", "registrar-sandbox"]);
const SITE = new Set([
  "settings",
  "cache",
  "purge_cache",
  "invalidate_cache",
  "argo",
  "smart_shield",
  "speed_api",
  "url_normalization",
  "managed_headers",
  "cloud_connector",
  "hostnames",
  "environments",
  "origin",
  "tags",
  "addressing",
  "origin_tls_client_auth",
  "custom_pages",
]);
const RULES = new Set([
  "rulesets",
  "pagerules",
  "rules",
  "filters",
  "snippets",
  "field_extractors",
]);
const CERT = new Set([
  "ssl",
  "acm",
  "custom_certificates",
  "client_certificates",
  "certificate_authorities",
  "certificates",
  "mtls_certificates",
  "keyless_certificates",
  "dcv_delegation",
  "ct",
  "custom_csrs",
]);
const PROT = new Set([
  "firewall",
  "bot_management",
  "rate_limits",
  "rate_limit_analytics",
  "page_shield",
  "api_gateway",
  "schema_validation",
  "token_validation",
  "leaked-credential-checks",
  "content-upload-scan",
  "security-center",
  "session_identifier",
  "fraud_detection",
  "ai-security",
  "botnet_feed",
  "ai-audit",
  "precursor",
]);
const TUN = new Set([
  "cfd_tunnel",
  "tunnels",
  "teamnet",
  "warp_connector",
  "connectivity",
  "infrastructure",
]);
const DEV = new Set([
  "gateway",
  "devices",
  "dex",
  "dlp",
  "dls",
  "browser-isolation",
  "browser-extension",
  "data-security",
  "cws",
  "one",
  "scim",
  "sso_connectors",
  "zt_risk_scoring",
  "warp",
  "zerotrust",
  "email-security",
  "resource-library",
  "reporting",
]);
const WORK = new Set([
  "workers",
  "workflows",
  "builds",
  "containers",
  "triggers",
  "observability",
  "live",
]);
const STORE = new Set([
  "d1",
  "storage",
  "r2",
  "r2-catalog",
  "queues",
  "hyperdrive",
  "pipelines",
  "vectorize",
  "artifacts",
  "event_notifications",
  "event_subscriptions",
  "slurper",
  "basin-catalog",
  "k2",
]);
const KEYS = new Set([
  "secrets_store",
  "tokens",
  "oauth_clients",
  "client-secret",
  "oauth",
]);
const AI = new Set([
  "ai",
  "ai-gateway",
  "ai-search",
  "autorag",
  "agent-memory",
]);
const BROW = new Set([
  "browser-rendering",
  "browser-run",
  "browser",
  "urlscanner",
]);
const MEDIA = new Set([
  "stream",
  "images",
  "media",
  "calls",
  "realtime",
  "moq",
]);
const LOGS = new Set([
  "analytics",
  "analytics_engine",
  "logs",
  "logpush",
  "rum",
]);
const ALERT = new Set(["alerting", "healthchecks"]);
const LB = new Set([
  "load_balancers",
  "waiting_rooms",
  "spectrum",
  "custom_hostnames",
  "web3",
]);
const NET = new Set([
  "magic",
  "cni",
  "mnm",
  "pcaps",
  "diagnostics",
  "networkquality",
]);
const MONEY = new Set([
  "billing",
  "billable",
  "billable-usage",
  "subscriptions",
  "subscription",
  "invoices",
  "pay-invoice",
  "payment-methods",
  "pay-per-crawl",
  "pay-per-use",
  "wallets",
  "receipts",
  "monetization",
  "available_plans",
  "available_rate_plans",
  "entitlements",
]);
const PEOPLE = new Set(["members", "memberships", "roles", "iam", "shares"]);
const ACCOUNT = new Set(["accounts", "profile", "organizations"]);
const ATTACK = new Set([
  "cloudforce-one",
  "intel",
  "brand-protection",
  "vuln_scanner",
  "abuse-reports",
  "managed-defense",
]);
const DOM = new Set([
  "zones",
  "custom_ns",
  "hold",
  "activation_check",
  "move",
  "bulk",
  "dns",
]);

const TOP = new Set([
  "accounts",
  "zones",
  "user",
  "organizations",
  "tenants",
  "radar",
]);

const partsOf = (path: string) =>
  path.split("/").filter((part) => part && !part.startsWith("{"));

export const group: ApiConfig["group"] = ({ path }) => {
  const parts = partsOf(path);
  const top = TOP.has(parts[0] ?? "") ? (parts[0] ?? "") : "";
  const area = top && parts.length > 1 ? (parts[1] ?? "") : (parts[0] ?? "");
  const rest = parts.join("/");
  if (top === "radar") return "cloudflare/radar";
  if (
    /(^|\/)(audit_logs|logs\/audit)(\/|$)/.test(rest) ||
    rest.endsWith("audit_logs")
  )
    return "cloudflare/audit";
  if (area === "request-tracer") return "cloudflare/request-tracer";
  if (DNS.has(area) || path.includes("/dns_records")) return "cloudflare/dns";
  if (BUY.has(area)) return "cloudflare/buying-domains";
  if (TUN.has(area)) return "cloudflare/tunnels";
  if (area === "access") return "cloudflare/access";
  if (
    MONEY.has(area) ||
    (top === "accounts" &&
      ["ai-gateway/billing", "bulk/subscriptions", "settings/ut-billing"].some(
        (prefix) => rest.startsWith(`accounts/${prefix}`),
      )) ||
    (top === "zones" && rest === "zones/ssl/certificate_packs/order")
  )
    return "cloudflare/money";
  if (SITE.has(area)) return "cloudflare/site";
  if (RULES.has(area)) return "cloudflare/rules";
  if (area === "custom_hostnames" && parts.includes("certificate_pack"))
    return "cloudflare/certificates";
  if (CERT.has(area)) return "cloudflare/certificates";
  if (PROT.has(area)) return "cloudflare/protection";
  if (area === "challenges") return "cloudflare/turnstile";
  if (area === "email" || area === "email-security") return "cloudflare/mail";
  if (DEV.has(area)) return "cloudflare/devices";
  if (WORK.has(area)) return "cloudflare/workers";
  if (area === "pages" || parts[0] === "pages") return "cloudflare/pages";
  if (STORE.has(area)) return "cloudflare/storage";
  if (KEYS.has(area) || (top === "user" && area === "tokens"))
    return "cloudflare/keys";
  if (AI.has(area) || parts[0] === "ai") return "cloudflare/ai";
  if (BROW.has(area)) return "cloudflare/browser";
  if (
    area === "realtime" &&
    parts.includes("participants") &&
    parts.includes("token")
  )
    return "cloudflare/people";
  if (MEDIA.has(area)) return "cloudflare/media";
  if (LOGS.has(area)) return "cloudflare/logs";
  if (ALERT.has(area)) return "cloudflare/alerts";
  if (LB.has(area)) return "cloudflare/load-balancing";
  if (NET.has(area)) return "cloudflare/networks";
  if (PEOPLE.has(area)) return "cloudflare/people";
  if (
    top === "user" ||
    top === "organizations" ||
    top === "tenants" ||
    ACCOUNT.has(area) ||
    path === "/accounts" ||
    path === "/accounts/{account_id}"
  )
    return "cloudflare/account";
  if (ATTACK.has(area)) return "cloudflare/attackers";
  if (
    DOM.has(area) ||
    path === "/zones" ||
    path === "/zones/{zone_id}" ||
    (top === "zones" && parts.length === 1)
  )
    return "cloudflare/domains";
  return "cloudflare/other";
};
