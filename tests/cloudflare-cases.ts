import { expect } from "bun:test";
import { idOf, TUNNEL_ID } from "./fake-cloudflare-data";
import { MAILBOX, NEW_MAILBOX, VISITOR } from "./fake-cloudflare-sites-data";
import type { ToolCase } from "./tool-case";

/** One call for each of Cloudflare's tools but the older ones, which cloudflare.test.ts has. */

const V4 = "/client/v4";
const ACCOUNT = `${V4}/accounts/${"a".repeat(32)}`;
const zoneAt = (name: string) => `${V4}/zones/${idOf(name)}`;
const COM = zoneAt("example.com");
const ORG = zoneAt("example.org");

const domains: ToolCase[] = [
  {
    tool: "cloudflare_list_domain_registrations",
    output: {
      registrations: [
        {
          domain: "example.com",
          status: "active",
          expiresAt: "2027-01-15T10:00:00Z",
          renewsItself: false,
          isLocked: true,
        },
        { domain: "example.org", renewsItself: true },
      ],
      hasMore: false,
    },
  },
  {
    tool: "cloudflare_list_certificates",
    input: { zone: "example.com" },
    output: {
      certificates: [
        {
          type: "universal",
          hosts: ["example.com", "*.example.com"],
          issuer: "google",
          // The one that ends first.
          expiresAt: "2027-02-01T00:00:00Z",
          problems: [],
        },
        {
          status: "validation_timed_out",
          expiresAt: null,
          problems: ["SERVFAIL looking up CAA"],
        },
      ],
    },
  },
  {
    tool: "cloudflare_get_zone_settings",
    input: { zone: "example.com" },
    output: {
      settings: { ssl: "full", development_mode: "off", http3: "on" },
    },
  },
  {
    tool: "cloudflare_change_zone_setting",
    input: { zone: "example.com", setting: "browser_cache_ttl", value: "0" },
    output: { setting: "browser_cache_ttl", before: 14400, after: 0 },
    change: {
      method: "PATCH",
      path: `${COM}/settings/browser_cache_ttl`,
      body: { value: 0 },
    },
  },
  {
    tool: "cloudflare_set_development_mode",
    input: { zone: "example.com", state: "on" },
    output: { before: "off", after: "on" },
    change: {
      method: "PATCH",
      path: `${COM}/settings/development_mode`,
      body: { value: "on" },
    },
  },
  {
    tool: "cloudflare_purge_cache",
    input: {
      zone: "example.com",
      addresses: "https://example.com/a.css,https://www.example.com/b.js",
    },
    output: {
      purged: ["https://example.com/a.css", "https://www.example.com/b.js"],
    },
    change: {
      method: "POST",
      path: `${COM}/purge_cache`,
      body: {
        files: ["https://example.com/a.css", "https://www.example.com/b.js"],
      },
    },
  },
];

const redirectRules = `${ORG}/rulesets/${idOf("redirects")}/rules`;

const sites: ToolCase[] = [
  {
    tool: "cloudflare_get_zone_traffic",
    input: { zone: "example.com", days: 2 },
    output: {
      total: { requests: 300, cachedRequests: 150, pageViews: 30 },
      days: [{ date: "2026-12-23", visitors: 7 }, { visitors: 9 }],
    },
  },
  {
    tool: "cloudflare_list_redirects",
    input: { zone: "example.org" },
    output: {
      redirects: [
        {
          id: idOf("old-blog"),
          name: "Old blog",
          from: "blog.example.org",
          to: "https://www.example.com",
          status: 301,
          keepsPath: true,
          keepsQuery: true,
          isOn: true,
        },
        {
          id: idOf("by-hand"),
          from: null,
          to: "https://www.example.org/fr",
          expression: expect.stringContaining("FR"),
        },
      ],
    },
  },
  {
    tool: "cloudflare_create_redirect",
    input: {
      zone: "example.com",
      name: "Shop",
      from: "https://Shop.example.com/old/*",
      to: "https://www.example.com/shop",
      status: 301,
    },
    output: { created: { name: "Shop", from: "shop.example.com/old/*" } },
    // The zone had none yet, so its list is made too.
    change: {
      method: "POST",
      path: `${COM}/rulesets`,
      body: {
        name: "default",
        kind: "zone",
        phase: "http_request_dynamic_redirect",
        rules: [
          {
            action: "redirect",
            description: "Shop",
            enabled: true,
            expression:
              'http.host eq "shop.example.com" and starts_with(http.request.uri.path, "/old/")',
            action_parameters: {
              from_value: {
                target_url: { value: "https://www.example.com/shop" },
                status_code: 301,
                preserve_query_string: true,
              },
            },
          },
        ],
      },
    },
  },
  {
    tool: "cloudflare_update_redirect",
    input: {
      zone: "example.org",
      redirect: idOf("old-blog"),
      to: "https://blog.example.com",
      state: "off",
    },
    output: {
      before: { to: "https://www.example.com", isOn: true },
      after: { to: "https://blog.example.com", isOn: false, keepsPath: true },
    },
    change: {
      method: "PATCH",
      path: `${redirectRules}/${idOf("old-blog")}`,
      body: {
        ref: "ref-old-blog",
        action: "redirect",
        description: "Old blog",
        enabled: false,
        expression: 'http.host eq "blog.example.org"',
        action_parameters: {
          from_value: {
            target_url: {
              expression:
                'concat("https://blog.example.com", http.request.uri.path)',
            },
            status_code: 301,
            preserve_query_string: true,
          },
        },
      },
    },
  },
  {
    tool: "cloudflare_delete_redirect",
    input: { zone: "example.org", redirect: idOf("by-hand") },
    output: { deleted: { id: idOf("by-hand"), name: "Language" } },
    change: { method: "DELETE", path: `${redirectRules}/${idOf("by-hand")}` },
  },
  {
    tool: "cloudflare_list_workers",
    output: {
      workers: [
        {
          name: "hello",
          domains: ["hello.example.com"],
          routes: ["example.org/api/*"],
        },
        { name: "cleanup", domains: [], routes: [] },
      ],
    },
  },
  {
    tool: "cloudflare_list_pages_projects",
    output: {
      projects: [
        {
          name: "landing",
          addresses: ["landing.pages.dev", "www.example.org"],
          repository: "ada/landing",
          live: { id: "dep-new", branch: "main", status: "success" },
        },
        { name: "by-upload", repository: null, live: null },
      ],
    },
  },
  {
    tool: "cloudflare_list_pages_deployments",
    input: { project: "landing" },
    output: {
      deployments: [
        { id: "dep-new", isLive: true },
        { id: "dep-try", status: "failure", stage: "build", isLive: false },
        { id: "dep-old" },
      ],
    },
  },
  {
    tool: "cloudflare_get_pages_build_log",
    input: { project: "landing", deployment: "dep-try", limit: 2 },
    output: {
      lines: ["Installing", "error: no such module"],
      hasMore: true,
    },
  },
  {
    tool: "cloudflare_deploy_pages_branch",
    input: { project: "landing" },
    output: { deployment: { environment: "production", branch: "main" } },
    change: {
      method: "POST",
      path: `${ACCOUNT}/pages/projects/landing/deployments`,
      body: { branch: "main" },
    },
  },
  {
    tool: "cloudflare_roll_back_pages",
    input: { project: "landing", deployment: "dep-old" },
    output: { before: { id: "dep-new" }, after: { id: "dep-old" } },
    change: {
      method: "POST",
      path: `${ACCOUNT}/pages/projects/landing/deployments/dep-old/rollback`,
      body: {},
    },
  },
  {
    tool: "cloudflare_list_r2_buckets",
    output: { buckets: [{ name: "photos", location: "weur" }], hasMore: false },
  },
];

const firewallRules = `${ORG}/rulesets/${idOf("firewall")}/rules`;

const protection: ToolCase[] = [
  {
    tool: "cloudflare_list_firewall_rules",
    input: { zone: "example.org" },
    output: {
      rules: [
        {
          id: idOf("no-admin"),
          name: "Admin only from home",
          action: "block",
          address: "www.example.org/admin",
          exceptCountries: ["NL", "BE"],
        },
        { name: "Bots", expression: '(http.user_agent contains "curl")' },
      ],
    },
  },
  {
    tool: "cloudflare_create_firewall_rule",
    input: {
      zone: "example.com",
      name: "Not from there",
      action: "block",
      countries: "ru, kp",
      ips: "203.0.113.0/24,2001:db8::1",
    },
    output: {
      created: {
        address: null,
        countries: ["RU", "KP"],
        exceptAddresses: ["tools.example.com", "box.lab.example.com"],
      },
    },
    change: {
      method: "POST",
      path: `${COM}/rulesets`,
      body: {
        name: "default",
        kind: "zone",
        phase: "http_request_firewall_custom",
        rules: [
          {
            action: "block",
            description: "Not from there",
            enabled: true,
            expression:
              'ip.src.country in {"RU" "KP"} and ip.src in {203.0.113.0/24 2001:db8::1} and not http.host in {"tools.example.com" "box.lab.example.com"}',
          },
        ],
      },
    },
  },
  {
    tool: "cloudflare_update_firewall_rule",
    input: {
      zone: "example.org",
      rule: idOf("no-admin"),
      exceptCountries: "",
      exceptIps: "198.51.100.7",
    },
    output: {
      before: { exceptCountries: ["NL", "BE"] },
      after: { exceptCountries: null, exceptIps: ["198.51.100.7"] },
    },
    change: {
      method: "PATCH",
      path: `${firewallRules}/${idOf("no-admin")}`,
      body: {
        ref: "ref-no-admin",
        logging: { enabled: true },
        action: "block",
        description: "Admin only from home",
        enabled: true,
        expression:
          'http.host eq "www.example.org" and starts_with(http.request.uri.path, "/admin") and not ip.src in {198.51.100.7}',
      },
    },
  },
  {
    tool: "cloudflare_delete_firewall_rule",
    input: { zone: "example.org", rule: idOf("no-admin") },
    output: { deleted: { name: "Admin only from home" } },
    change: { method: "DELETE", path: `${firewallRules}/${idOf("no-admin")}` },
  },
  {
    tool: "cloudflare_list_firewall_events",
    input: { zone: "example.org", limit: 1 },
    output: {
      events: [{ action: "block", ip: VISITOR, path: "/admin" }],
      hasMore: true,
    },
  },
  {
    tool: "cloudflare_create_access_application",
    input: {
      name: "Photos",
      address: "photos.example.com",
      policies: "ada",
    },
    output: {
      created: { name: "Photos", domain: "photos.example.com" },
    },
    change: {
      method: "POST",
      path: `${ACCOUNT}/access/apps`,
      body: {
        name: "Photos",
        type: "self_hosted",
        domain: "photos.example.com",
        session_duration: "24h",
        policies: [{ id: "policy-ada", precedence: 1 }],
      },
    },
  },
  {
    tool: "cloudflare_update_access_application",
    input: { application: "notes", session: "30m" },
    output: { before: { name: "Notes" }, after: { sessionDuration: "30m" } },
    change: {
      method: "PUT",
      path: `${ACCOUNT}/access/apps/app-notes`,
      body: {
        name: "Notes",
        type: "self_hosted",
        domain: "notes.example.com",
        destinations: [{ type: "public", uri: "notes.example.com" }],
        // Not one that we show, so it has to survive.
        allowed_idps: ["idp-1"],
        session_duration: "30m",
        policies: [{ id: "policy-ada", precedence: 1 }],
      },
    },
  },
  {
    tool: "cloudflare_delete_access_application",
    input: { application: "Notes" },
    output: { deleted: { name: "Notes" } },
    change: { method: "DELETE", path: `${ACCOUNT}/access/apps/app-notes` },
  },
  {
    tool: "cloudflare_create_access_policy",
    input: {
      name: "Family",
      decision: "allow",
      emails: "ada@example.com,bob@example.com",
      onlyFromCountries: "nl",
    },
    output: { created: { name: "Family", isShared: true } },
    change: {
      method: "POST",
      path: `${ACCOUNT}/access/policies`,
      body: {
        name: "Family",
        decision: "allow",
        include: [
          { email: { email: "ada@example.com" } },
          { email: { email: "bob@example.com" } },
        ],
        require: [{ geo: { country_code: "NL" } }],
      },
    },
  },
  {
    tool: "cloudflare_update_access_policy",
    input: { policy: "Ada", emails: "ada@example.net" },
    output: {
      before: { include: ["email ada@example.com"] },
      after: { include: ["email ada@example.net"] },
    },
    change: {
      method: "PUT",
      path: `${ACCOUNT}/access/policies/policy-ada`,
      body: {
        name: "Ada",
        decision: "allow",
        include: [{ email: { email: "ada@example.net" } }],
        require: [{ geo: { country_code: "NL" } }],
        exclude: [{ new_kind: { some: "thing" } }],
      },
    },
  },
  {
    tool: "cloudflare_delete_access_policy",
    input: { policy: "policy-ada" },
    output: { deleted: { name: "Ada" } },
    change: {
      method: "DELETE",
      path: `${ACCOUNT}/access/policies/policy-ada`,
    },
  },
  {
    tool: "cloudflare_extend_access_service_token",
    input: { token: "ci" },
    output: {
      before: { expiresAt: "2027-01-02T03:04:05Z" },
      after: { expiresAt: "2027-12-24T01:02:03Z" },
    },
    change: {
      method: "POST",
      path: `${ACCOUNT}/access/service_tokens/token-ci/refresh`,
      body: {},
    },
  },
  {
    tool: "cloudflare_delete_access_service_token",
    input: { token: "ci" },
    output: { deleted: { name: "ci" } },
    change: {
      method: "DELETE",
      path: `${ACCOUNT}/access/service_tokens/token-ci`,
    },
  },
  {
    tool: "cloudflare_list_access_logins",
    output: {
      logins: [
        { gotIn: true, email: "ada@example.com", ip: VISITOR },
        { gotIn: false, email: "eve@example.net" },
      ],
    },
  },
];

const settingsOf = `${ACCOUNT}/cfd_tunnel/${TUNNEL_ID}/configurations`;
const GARAGE = {
  hostname: "garage.example.com",
  service: "http://localhost:80",
};
const NOWHERE = { service: "http_status:404" };

const tunnels: ToolCase[] = [
  {
    tool: "cloudflare_add_tunnel_route",
    input: {
      tunnel: "garage",
      address: "nas.example.com",
      service: "https://10.0.0.5:5001",
      ignoreCertificate: "on",
    },
    output: {
      added: { hostname: "nas.example.com", ignoresCertificate: true },
    },
    change: {
      method: "PUT",
      path: settingsOf,
      body: {
        config: {
          ingress: [
            GARAGE,
            {
              hostname: "nas.example.com",
              service: "https://10.0.0.5:5001",
              originRequest: { noTLSVerify: true },
            },
            NOWHERE,
          ],
        },
      },
    },
  },
  {
    tool: "cloudflare_change_tunnel_route",
    input: {
      tunnel: "garage",
      address: "garage.example.com",
      service: "http://localhost:8080",
    },
    output: {
      before: { service: "http://localhost:80" },
      after: { service: "http://localhost:8080" },
    },
    change: {
      method: "PUT",
      path: settingsOf,
      body: {
        config: {
          ingress: [{ ...GARAGE, service: "http://localhost:8080" }, NOWHERE],
        },
      },
    },
  },
  {
    tool: "cloudflare_remove_tunnel_route",
    input: { tunnel: "garage", address: "garage.example.com" },
    output: { removed: { hostname: "garage.example.com" } },
    change: {
      method: "PUT",
      path: settingsOf,
      body: { config: { ingress: [NOWHERE] } },
    },
  },
];

const emailRules = `${COM}/email/routing/rules`;
const toBox = [{ type: "forward", value: [MAILBOX] }];

const email: ToolCase[] = [
  {
    tool: "cloudflare_list_email_rules",
    input: { zone: "example.com" },
    output: {
      isOn: true,
      rules: [
        {
          id: idOf("hello"),
          to: "hello@example.com",
          does: "forward",
          forwardsTo: [MAILBOX],
          isOn: true,
        },
        { to: "bills@example.com", does: "worker", forwardsTo: [] },
      ],
      allOtherAddresses: { does: "drop", isOn: false },
    },
  },
  {
    tool: "cloudflare_list_email_addresses",
    output: {
      addresses: [
        { email: MAILBOX, isVerified: true },
        { email: NEW_MAILBOX, isVerified: false },
      ],
    },
  },
  {
    tool: "cloudflare_create_email_address",
    input: { email: "cleo@mail.example.net" },
    output: { created: { email: "cleo@mail.example.net", isVerified: false } },
    change: {
      method: "POST",
      path: `${ACCOUNT}/email/routing/addresses`,
      body: { email: "cleo@mail.example.net" },
    },
  },
  {
    tool: "cloudflare_delete_email_address",
    input: { email: NEW_MAILBOX },
    output: { deleted: { email: NEW_MAILBOX } },
    change: {
      method: "DELETE",
      path: `${ACCOUNT}/email/routing/addresses/${idOf("mailbox-2")}`,
    },
  },
  {
    tool: "cloudflare_create_email_rule",
    input: {
      zone: "example.com",
      address: "shop@example.com",
      forwardTo: MAILBOX,
    },
    output: { created: { to: "shop@example.com", forwardsTo: [MAILBOX] } },
    change: {
      method: "POST",
      path: emailRules,
      body: {
        name: "Mail to shop@example.com",
        enabled: true,
        matchers: [{ type: "literal", field: "to", value: "shop@example.com" }],
        actions: toBox,
      },
    },
  },
  {
    tool: "cloudflare_update_email_rule",
    input: { zone: "example.com", rule: idOf("hello"), state: "off" },
    output: { before: { isOn: true }, after: { isOn: false } },
    change: {
      method: "PUT",
      path: `${emailRules}/${idOf("hello")}`,
      body: {
        name: "Hello",
        enabled: false,
        priority: 0,
        matchers: [
          { type: "literal", field: "to", value: "hello@example.com" },
        ],
        actions: toBox,
      },
    },
  },
  {
    tool: "cloudflare_delete_email_rule",
    input: { zone: "example.com", rule: idOf("hello") },
    output: { deleted: { to: "hello@example.com" } },
    change: { method: "DELETE", path: `${emailRules}/${idOf("hello")}` },
  },
  {
    tool: "cloudflare_set_catch_all_email",
    input: { zone: "example.com", action: "forward", forwardTo: MAILBOX },
    output: { before: { isOn: false }, after: { forwardsTo: [MAILBOX] } },
    change: {
      method: "PUT",
      path: `${emailRules}/catch_all`,
      body: {
        name: "",
        enabled: true,
        matchers: [{ type: "all" }],
        actions: toBox,
      },
    },
  },
];

export const CLOUDFLARE_CASES: readonly ToolCase[] = [
  ...domains,
  ...sites,
  ...protection,
  ...tunnels,
  ...email,
];
