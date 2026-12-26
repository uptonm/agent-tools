/** OAuth's ID for each permission, and its name in Cloudflare's dashboard. */
export type Scopes = Readonly<Record<string, string>>;

// The bucket lookup uses the existing workers-r2.read permission.
export const ARTIFACT_SCOPES = {
  "account-api-tokens.write": "Account API Tokens Edit",
  "workers-r2-bucket-item.write": "Workers R2 Storage Bucket Item Edit",
} as const satisfies Scopes;

export const hasArtifactGrant = (grantedScopes?: string) =>
  Object.keys(ARTIFACT_SCOPES).every((scope) =>
    grantedScopes?.split(" ").includes(scope),
  );

export const ARTIFACT_CLIENT_SETUP = `Add ${Object.values(ARTIFACT_SCOPES).join(" and ")} to the Agent Tools OAuth client in Cloudflare. Leave Required off for both.`;

export const ARTIFACT_TOKEN_PERMISSIONS = `${ARTIFACT_CLIENT_SETUP} On the Cloudflare connector page, turn on Artifact token provisioning, save, and reconnect. Approve both scopes and keep Workers R2 Storage Read granted.`;

/** What the tools need. Connect saves nothing when one of these is missing. */
export const TOOL_SCOPES: Scopes = {
  // Also says which account a zone is in, so no permission on the account itself is needed.
  "zone.read": "Zone Read",
  // Includes reading them.
  "dns.write": "DNS Write",
  "argotunnel.read": "Cloudflare Tunnel Read",
  "access-app.read": "Access: Apps Read",
  "access-policy.read": "Access: Policies Read",
  "access-service-token.read": "Access: Service Tokens Read",
};

/**
 * What the Connect button asks for besides. The user may leave out any of
 * them, and then the tools that need it say so: see `needing` in client.ts.
 * Not every one has a tool, so that one that comes later needs no new sign-in.
 * Cloudflare refuses the whole sign-in when the server's client doesn't have
 * one of them.
 */
export const OPTIONAL_SCOPES = {
  "access-app.write": "Access: Apps Write",
  "access-audit-log.read": "Access: Audit Logs Read",
  "access-group.read": "Access: Groups Read",
  "access-group.write": "Access: Groups Write",
  "access-idp.read": "Access: Identity Providers Read",
  "access-idp.write": "Access: Identity Providers Write",
  "access-policy.write": "Access: Policies Write",
  "access-service-token.write": "Access: Service Tokens Write",
  "account-analytics.read": "Account Analytics Read",
  "account-settings.read": "Account Settings Read",
  "ai.read": "Workers AI Read",
  "ai.write": "Workers AI Write",
  "aig.read": "AI Gateway Read",
  "aig.write": "AI Gateway Write",
  "analytics.read": "Analytics Read",
  "argotunnel.write": "Cloudflare Tunnel Write",
  // The only one that isn't in Cloudflare's public code, so its name may differ.
  "audit-logs.read": "Audit Logs Read",
  "cache-settings.read": "Cache Settings Read",
  "cache-settings.write": "Cache Settings Write",
  "cache.purge": "Cache Purge",
  "challenge-widgets.read": "Turnstile Sites Read",
  "challenge-widgets.write": "Turnstile Sites Write",
  "d1.read": "D1 Read",
  "d1.write": "D1 Write",
  "dynamic-redirect.read": "Dynamic URL Redirects Read",
  "dynamic-redirect.write": "Dynamic URL Redirects Write",
  "email-routing-address.read": "Email Routing Addresses Read",
  "email-routing-address.write": "Email Routing Addresses Write",
  "email-routing-rule.read": "Email Routing Rules Read",
  "email-routing-rule.write": "Email Routing Rules Write",
  "firewall-services.read": "Firewall Services Read",
  "firewall-services.write": "Firewall Services Write",
  "logs.read": "Logs Read",
  "mass-url-redirects.read": "Mass URL Redirects Read",
  "mass-url-redirects.write": "Mass URL Redirects Write",
  "notifications.read": "Notifications Read",
  "notifications.write": "Notifications Write",
  "page-rules.read": "Page Rules Read",
  "page-rules.write": "Page Rules Write",
  "page.read": "Pages Read",
  "page.write": "Pages Write",
  "query-cache.read": "Hyperdrive Read",
  "query-cache.write": "Hyperdrive Write",
  "queues.read": "Queues Read",
  "queues.write": "Queues Write",
  "registrar-domains.read": "Registrar Domains Read",
  "ssl-and-certificates.read": "SSL and Certificates Read",
  "ssl-and-certificates.write": "SSL and Certificates Write",
  "teams-networks.read": "Cloudflare One Networks Read",
  "teams-networks.write": "Cloudflare One Networks Write",
  "teams.read": "Zero Trust Read",
  "transform-rules.read": "Transform Rules Read",
  "transform-rules.write": "Transform Rules Write",
  "vectorize.read": "Vectorize Read",
  "vectorize.write": "Vectorize Write",
  "workers-ci.read": "Workers CI Read",
  "workers-ci.write": "Workers CI Write",
  "workers-kv-storage.read": "Workers KV Storage Read",
  "workers-kv-storage.write": "Workers KV Storage Write",
  "workers-observability.read": "Workers Observability Read",
  "workers-observability.write": "Workers Observability Write",
  "workers-r2.read": "Workers R2 Storage Read",
  "workers-r2.write": "Workers R2 Storage Write",
  "workers-routes.read": "Workers Routes Read",
  "workers-routes.write": "Workers Routes Write",
  "workers-scripts.content_read": "Workers Content Read-Only",
  "workers-scripts.edit": "Workers Editor",
  "workers-scripts.metadata_read": "Workers Metadata Read-Only",
  "workers-tail.read": "Workers Tail Read",
  "zone-dns-settings.read": "Zone DNS Settings Read",
  "zone-dns-settings.write": "Zone DNS Settings Write",
  "zone-settings.read": "Zone Settings Read",
  "zone-settings.write": "Zone Settings Write",
  "zone-transform-rules.read": "Zone Transform Rules Read",
  "zone-transform-rules.write": "Zone Transform Rules Write",
  "zone-waf.read": "Zone WAF Read",
  "zone-waf.write": "Zone WAF Write",
} as const satisfies Scopes;
export type OptionalScope = keyof typeof OPTIONAL_SCOPES;

/** What setting up the home box needs. */
export const SETUP_SCOPES: Scopes = {
  "zone.read": "Zone Read",
  "dns.write": "DNS Write",
  "argotunnel.write": "Cloudflare Tunnel Write",
  "access-app.write": "Access: Apps Write",
  "access-policy.write": "Access: Policies Write",
  "access-service-token.write": "Access: Service Tokens Write",
};

/**
 * What it asks for, in a sign-in of its own that's ended right after. The
 * server's client has the tools' permissions as required ones, and Cloudflare's
 * docs don't say what happens when a request leaves out one of those.
 */
export const SETUP_REQUEST: Scopes = { ...TOOL_SCOPES, ...SETUP_SCOPES };
