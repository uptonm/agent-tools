import { idOf } from "./fake-cloudflare-data";

/** What the fake Cloudflare account holds of sites, rules and mail. */

/** Cloudflare sends a Pages project's variables along with everything about it. No tool may pass them on. */
export const PAGES_SECRET = "pages-variable-1";
export const MAILBOX = "ada@mail.example.net";
export const NEW_MAILBOX = "bob@mail.example.net";
export const VISITOR = "203.0.113.77";

const CREATED = "2026-01-02T03:04:05Z";

const zoneSettings = () =>
  ({
    ssl: "full",
    always_use_https: "off",
    automatic_https_rewrites: "on",
    min_tls_version: "1.2",
    security_level: "medium",
    browser_cache_ttl: 14400,
    websockets: "on",
    development_mode: "off",
    http3: "on",
    // Nobody needs to see this one.
    pseudo_ipv4: "off",
  }) as Record<string, string | number>;

export const createSettings = () => ({
  [idOf("example.com")]: zoneSettings(),
  [idOf("example.org")]: zoneSettings(),
});

export interface FakeRule {
  id: string;
  version: string;
  last_updated: string;
  action: string;
  expression: string;
  description?: string;
  enabled?: boolean;
  action_parameters?: object;
  [other: string]: unknown;
}

const rule = (
  id: string,
  action: string,
  description: string,
  expression: string,
  more: object = {},
): FakeRule => ({
  id: idOf(id),
  version: "1",
  last_updated: CREATED,
  ref: `ref-${id}`,
  enabled: true,
  ...{ action, description, expression },
  ...more,
});

const redirectTo = (target_url: object, status_code: number) => ({
  action_parameters: {
    from_value: { target_url, status_code, preserve_query_string: true },
  },
});

export interface FakeRuleset {
  id: string;
  kind: string;
  phase: string;
  rules: FakeRule[];
}

/** example.com has none yet. */
export const createRulesets = (): Record<string, FakeRuleset[]> => ({
  [idOf("example.com")]: [],
  [idOf("example.org")]: [
    {
      id: idOf("redirects"),
      kind: "zone",
      phase: "http_request_dynamic_redirect",
      rules: [
        rule(
          "old-blog",
          "redirect",
          "Old blog",
          '(http.host eq "blog.example.org")',
          redirectTo(
            {
              expression:
                'concat("https://www.example.com", http.request.uri.path)',
            },
            301,
          ),
        ),
        rule(
          "by-hand",
          "redirect",
          "Language",
          '(ip.src.country eq "FR" or ip.src.country eq "BE") and http.request.uri.path eq "/"',
          redirectTo({ value: "https://www.example.org/fr" }, 302),
        ),
      ],
    },
    {
      id: idOf("firewall"),
      kind: "zone",
      phase: "http_request_firewall_custom",
      rules: [
        rule(
          "no-admin",
          "block",
          "Admin only from home",
          'http.host eq "www.example.org" and starts_with(http.request.uri.path, "/admin") and not ip.src.country in {"NL" "BE"}',
          { logging: { enabled: true } },
        ),
        rule(
          "bots",
          "managed_challenge",
          "Bots",
          '(http.user_agent contains "curl")',
        ),
      ],
    },
  ],
});

/** Two pages of one each. */
export const createRegistrations = () => [
  {
    domain_name: "example.com",
    status: "active",
    created_at: CREATED,
    expires_at: "2027-01-15T10:00:00Z",
    auto_renew: false,
    locked: true,
    privacy_mode: "redaction",
  },
  {
    domain_name: "example.org",
    status: "active",
    created_at: CREATED,
    expires_at: "2027-06-15T10:00:00Z",
    auto_renew: true,
    locked: true,
    privacy_mode: "redaction",
  },
];

export const createCertificates = () => [
  {
    id: "pack-1",
    type: "universal",
    status: "active",
    hosts: ["example.com", "*.example.com"],
    certificate_authority: "google",
    certificates: [
      { id: "c-1", expires_on: "2027-03-01T00:00:00Z" },
      { id: "c-2", expires_on: "2027-02-01T00:00:00Z" },
    ],
  },
  {
    id: "pack-2",
    type: "advanced",
    status: "validation_timed_out",
    hosts: ["deep.lab.example.com"],
    certificates: [],
    validation_errors: [{ message: "SERVFAIL looking up CAA" }],
  },
];

export const createWorkers = () => ({
  scripts: [
    { id: "hello", created_on: CREATED, modified_on: CREATED, tag: "t" },
    { id: "cleanup", created_on: CREATED, modified_on: CREATED },
  ],
  domains: [
    {
      id: "d-1",
      hostname: "hello.example.com",
      service: "hello",
      environment: "production",
      zone_name: "example.com",
    },
  ],
  routes: [{ id: "r-1", pattern: "example.org/api/*", script: "hello" }],
});

const variables = {
  env_vars: { TOKEN: { type: "plain_text", value: PAGES_SECRET } },
};

export interface FakeDeployment {
  id: string;
  environment: string;
  [other: string]: unknown;
}

export const deployment = (
  id: string,
  environment: string,
  branch: string,
  status: string,
  message: string,
): FakeDeployment => ({
  id,
  short_id: id.slice(0, 8),
  environment,
  url: `https://${id}.landing.pages.dev`,
  created_on: CREATED,
  latest_stage: { name: status === "failure" ? "build" : "deploy", status },
  deployment_trigger: {
    type: "github:push",
    metadata: { branch, commit_hash: "ad9ccd918a81", commit_message: message },
  },
  ...variables,
});

export const createPages = () => {
  const deployments = [
    deployment("dep-new", "production", "main", "success", "New colors"),
    deployment("dep-try", "preview", "try", "failure", "Try this"),
    deployment("dep-old", "production", "main", "success", "First version"),
  ];
  return {
    projects: [
      {
        id: "p-1",
        name: "landing",
        domains: ["landing.pages.dev", "www.example.org"],
        production_branch: "main",
        source: {
          type: "github",
          config: { owner: "ada", repo_name: "landing" },
        },
        deployment_configs: { production: variables },
        canonical_deployment: deployments[0] as FakeDeployment | undefined,
      },
      {
        id: "p-2",
        name: "by-upload",
        domains: ["by-upload.pages.dev"],
        production_branch: "main",
        canonical_deployment: undefined,
      },
    ],
    deployments,
    log: ["Cloning repository...", "Installing", "error: no such module"],
  };
};

export const createBuckets = () => [
  {
    name: "photos",
    location: "weur",
    storage_class: "Standard",
    creation_date: CREATED,
  },
];

export interface FakeEmailRule {
  id: string;
  name: string;
  enabled: boolean;
  priority?: number;
  matchers: { type: string; field?: string; value?: string }[];
  actions: { type: string; value?: string[] }[];
}

const forward = (to: string) => [{ type: "forward", value: [to] }];

export const createMail = () => ({
  mailboxes: [
    { id: idOf("mailbox"), email: MAILBOX, verified: CREATED as string | null },
    { id: idOf("mailbox-2"), email: NEW_MAILBOX, verified: null },
  ].map((each) => ({ ...each, tag: each.id, created: CREATED })),
  rules: {
    [idOf("example.com")]: [
      {
        id: idOf("hello"),
        name: "Hello",
        enabled: true,
        priority: 0,
        matchers: [
          { type: "literal", field: "to", value: "hello@example.com" },
        ],
        actions: forward(MAILBOX),
      },
      {
        id: idOf("bills"),
        name: "Bills",
        enabled: true,
        priority: 1,
        matchers: [
          { type: "literal", field: "to", value: "bills@example.com" },
        ],
        actions: [{ type: "worker", value: ["cleanup"] }],
      },
    ],
    [idOf("example.org")]: [],
  } as Record<string, FakeEmailRule[]>,
  catchAll: Object.fromEntries(
    ["example.com", "example.org"].map((name) => [
      idOf(name),
      {
        id: idOf(`all-${name.slice(-3)}`),
        name: "",
        enabled: false,
        matchers: [{ type: "all" }],
        actions: [{ type: "drop" }],
      } as FakeEmailRule,
    ]),
  ),
});

export const createLogins = () => [
  {
    action: "login",
    allowed: true,
    app_domain: "wiki.example.com",
    app_uid: "app-wiki",
    connection: "onetimepin",
    created_at: "2026-12-24T09:00:00Z",
    ip_address: VISITOR,
    ray_id: "ray-1",
    user_email: "ada@example.com",
  },
  {
    action: "login",
    allowed: false,
    app_domain: "wiki.example.com",
    app_uid: "app-wiki",
    connection: "onetimepin",
    created_at: "2026-12-24T08:00:00Z",
    ip_address: VISITOR,
    ray_id: "ray-2",
    user_email: "eve@example.net",
  },
];

export const createEvents = () => [
  {
    datetime: "2026-12-24T09:30:00Z",
    action: "block",
    source: "firewallCustom",
    ruleId: idOf("no-admin"),
    clientIP: VISITOR,
    clientCountryName: "FR",
    clientRequestHTTPHost: "www.example.org",
    clientRequestPath: "/admin",
    userAgent: "Mozilla/5.0",
  },
  {
    datetime: "2026-12-24T08:30:00Z",
    action: "managed_challenge",
    source: "firewallCustom",
    ruleId: idOf("bots"),
    clientIP: VISITOR,
    clientCountryName: "FR",
    clientRequestHTTPHost: "www.example.org",
    clientRequestPath: "/",
    userAgent: "curl/8",
  },
];

const day = (date: string, requests: number, uniques: number) => ({
  dimensions: { date },
  sum: {
    requests,
    cachedRequests: requests / 2,
    bytes: requests * 1_000,
    cachedBytes: requests * 500,
    threats: 1,
    pageViews: requests / 10,
  },
  uniq: { uniques },
});

export const createTraffic = () => [
  day("2026-12-23", 100, 7),
  day("2026-12-24", 200, 9),
];

export const createSites = () => ({
  settings: createSettings(),
  rulesets: createRulesets(),
  registrations: createRegistrations(),
  certificates: createCertificates(),
  workers: createWorkers(),
  pages: createPages(),
  buckets: createBuckets(),
  mail: createMail(),
  logins: createLogins(),
  events: createEvents(),
  traffic: createTraffic(),
  purged: [] as unknown[],
});
export type Sites = ReturnType<typeof createSites>;
