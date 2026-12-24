/** OAuth's ID for each permission, and its name in Cloudflare's dashboard. */
export type Scopes = Readonly<Record<string, string>>;

/** What the Connect button asks for: the least that the tools need. */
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
