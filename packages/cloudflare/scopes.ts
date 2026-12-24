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

/** What setting up the home box asks for, in a sign-in of its own that's ended right after. */
export const SETUP_SCOPES: Scopes = {
  "zone.read": "Zone Read",
  "dns.write": "DNS Write",
  "argotunnel.write": "Cloudflare Tunnel Write",
  "access-app.write": "Access: Apps Write",
  "access-policy.write": "Access: Policies Write",
  "access-service-token.write": "Access: Service Tokens Write",
};
