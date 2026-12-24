/** What the fake Cloudflare account holds before a test changes it. */

/** Cloudflare sends these along with an Access application. No tool may pass them on. */
export const SCIM_PASSWORD = "scim-password-1";
export const SAAS_SECRET = "saas-client-secret-1";

export const ACCOUNT = { id: "a".repeat(32), name: "Example Home" };
export const OTHER_ACCOUNT = { id: "b".repeat(32), name: "Example Club" };

export interface FakeRecord {
  id: string;
  type: string;
  name: string;
  content: string;
  proxied: boolean;
  proxiable: boolean;
  ttl: number;
  priority?: number;
  comment: string | null;
  created_on: string;
  modified_on: string;
}

/** 32 characters, as Cloudflare's IDs have. */
export const idOf = (name: string) =>
  Buffer.from(name.padStart(16, "0")).toString("hex").slice(-32);

const CREATED = "2026-01-02T03:04:05.000000Z";

const record = (
  id: string,
  type: string,
  name: string,
  content: string,
  more: Partial<FakeRecord> = {},
): FakeRecord => ({
  id: idOf(id),
  type,
  name,
  content,
  proxied: false,
  proxiable: ["A", "AAAA", "CNAME"].includes(type),
  ttl: 1,
  comment: null,
  created_on: CREATED,
  modified_on: CREATED,
  ...more,
});

const zone = (name: string, account = ACCOUNT) => ({
  id: idOf(name),
  name,
  status: "active",
  paused: false,
  type: "full",
  name_servers: ["ada.ns.cloudflare.com", "bob.ns.cloudflare.com"],
  created_on: CREATED,
  account,
});

export const createZones = () => [zone("example.com"), zone("example.org")];

/** The hosted app is at tools.example.com, which leads on to a name in the other zone. */
export const createRecords = (): Record<string, FakeRecord[]> => ({
  [idOf("example.com")]: [
    record("apex", "A", "example.com", "192.0.2.1", { proxied: true }),
    record("mail", "MX", "example.com", "mx.example.net", { priority: 10 }),
    record("spf", "TXT", "example.com", '"v=spf1 -all"', { ttl: 300 }),
    record("caa", "CAA", "example.com", '0 issue "letsencrypt.org"'),
    record("tools", "CNAME", "tools.example.com", "app.example.org"),
    record("www", "CNAME", "www.example.com", "shop.example.net", {
      proxied: true,
      comment: "The shop",
    }),
    record("wild", "A", "*.lab.example.com", "192.0.2.9"),
    record("lab-note", "TXT", "note.lab.example.com", '"private words"'),
  ],
  [idOf("example.org")]: [
    record("app", "CNAME", "app.example.org", "cname.vercel-dns.com"),
    record("wild-org", "A", "*.example.org", "192.0.2.20"),
    record("ns", "NS", "team.example.org", "ns1.example.net"),
  ],
});

export const TUNNEL_ID = "11111111-2222-4333-8444-555555555555";

export const createTunnels = () => [
  {
    id: TUNNEL_ID,
    name: "garage",
    status: "healthy",
    config_src: "cloudflare",
    account_tag: ACCOUNT.id,
    created_at: CREATED,
    conns_active_at: CREATED as string | null,
    conns_inactive_at: null as string | null,
    connections: [
      {
        id: "c1",
        colo_name: "ams01",
        client_version: "2026.11.0",
        opened_at: CREATED,
        origin_ip: "198.51.100.7",
      },
    ],
  },
  {
    id: "99999999-2222-4333-8444-555555555555",
    name: "by-hand",
    status: "down",
    config_src: "local",
    account_tag: ACCOUNT.id,
    created_at: CREATED,
    conns_active_at: null,
    conns_inactive_at: CREATED,
    connections: [],
  },
];

export interface Ingress {
  hostname?: string;
  path?: string;
  service: string;
  originRequest?: object;
}

export const createRoutes = (): Map<string, Ingress[]> =>
  new Map([
    [
      TUNNEL_ID,
      [
        { hostname: "garage.example.com", service: "http://localhost:80" },
        { service: "http_status:404" },
      ],
    ],
  ]);

const allowAda = () => ({
  id: "policy-ada",
  name: "Ada",
  decision: "allow",
  reusable: true,
  include: [{ email: { email: "ada@example.com" } }],
  require: [{ geo: { country_code: "NL" } }],
  exclude: [{ new_kind: { some: "thing" } }],
});

export interface FakeApplication {
  id: string;
  name: string;
  type: string;
  domain: string;
  policies: object[];
  [other: string]: unknown;
}

export const createApplications = (): FakeApplication[] => [
  {
    id: "app-wiki",
    name: "Wiki",
    type: "self_hosted",
    domain: "wiki.example.com",
    destinations: [{ type: "public", uri: "wiki.example.com" }],
    aud: "aud-wiki",
    policies: [allowAda()],
    created_at: CREATED,
    updated_at: CREATED,
    scim_config: {
      idp_uid: "idp-1",
      remote_uri: "https://wiki.example.com/scim",
      authentication: {
        scheme: "httpbasic",
        user: "scim",
        password: SCIM_PASSWORD,
      },
    },
  },
  {
    id: "app-notes",
    name: "Notes",
    type: "self_hosted",
    domain: "notes.example.com",
    destinations: [{ type: "public", uri: "notes.example.com" }],
    aud: "aud-notes",
    allowed_idps: ["idp-1"],
    session_duration: "24h",
    policies: [{ ...allowAda(), precedence: 1 }],
    created_at: CREATED,
    updated_at: CREATED,
  },
  {
    id: "app-saas",
    name: "Payroll",
    type: "saas",
    domain: "payroll.example.net",
    policies: [],
    created_at: CREATED,
    updated_at: CREATED,
    saas_app: { auth_type: "oidc", client_secret: SAAS_SECRET },
  },
];

export const createPolicies = () => [allowAda()];

export const createServiceTokens = () => [
  {
    id: "token-ci",
    name: "ci",
    client_id: "ci-client-id.access",
    duration: "8760h",
    enabled: true,
    expires_at: "2027-01-02T03:04:05Z",
    last_seen_at: CREATED,
    created_at: CREATED,
    updated_at: CREATED,
  },
];
