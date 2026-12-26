import type { ApiRoute } from "@agent-tools/internal/api";

const projectRoutes = /^\/v1\/projects\/\{projectId\}\/routes(?:\/|$)/;
const firewallConfig = "/v1/security/firewall/config";
const sandboxNetworkPolicy =
  "/v2/sandboxes/sessions/{sessionId}/network-policy";

export function bodySecret({ path }: ApiRoute, name: string): boolean {
  if (projectRoutes.test(path)) {
    // Header maps can use arbitrary names, and conditions can match secret values.
    return ["headers", "env", "has", "missing", "conditions"].includes(name);
  }
  if (path === firewallConfig) return name === "value";
  if (path === sandboxNetworkPolicy)
    return name === "headers" || name === "queryString";
  if (path === "/v2/sandboxes/sessions/{sessionId}/cmd/{cmdId}/stdin")
    return name === "data";
  return name === "value" && /\/(?:env|variables|secrets)(?:\/|$)/.test(path);
}

/** Protect authored values when the service sends them back as well. */
export function secretField(path: string, name: string): boolean {
  if (
    /^(?:protectionBypass|aliasProtectionBypass|deployHooks|env|vsmValue|legacyValue|encryptedValue)$/i.test(
      name,
    )
  )
    return true;
  if (path.startsWith("/v4/aliases/") && name === "microfrontends") return true;
  if (
    /^(?:emailInviteCodes?|inviteCode|joinCode|inviteUrl|joinUrl)$/i.test(name)
  )
    return true;
  if (/\/(?:log-)?drains(?:\/|$)/.test(path))
    return name === "endpoint" || name === "headers";
  return bodySecret({ method: "GET", path }, name);
}
