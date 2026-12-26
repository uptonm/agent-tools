import type { ApiConfig } from "@agent-tools/internal/api";

const partsOf = (path: string) => path.split("/").filter(Boolean);

// The pinned schema also lists fixed account and zone paths for the other
// shared templates. The runner would refuse both choices on those tools.
const hasDistinctZoneCall = new Set([
  "GET firewall/access_rules/rules/{rule_id}",
  "GET intel/sinkholes/{sinkhole_id}/ingresses",
  "GET subscriptions",
  "PATCH access/organizations",
  "POST custom_ns",
]);

const credentialResources = new Set([
  "api_tokens",
  "basic-auth-credentials",
  "client-secret",
  "client_certificates",
  "credential",
  "credential_sets",
  "credentials",
  "deploy_hooks",
  "direct_upload",
  "idp_federation_grants",
  "invites",
  "preview_tokens",
  "psk",
  "psk_generate",
  "rotate_keys",
  "rotate_secret",
  "secrets",
  "secrets-bulk",
  "service_tokens",
  "signing_keys",
  "temp-access-credentials",
  "token",
  "tokens",
  "turn_keys",
]);

export const never: ApiConfig["never"] = ({ method, path }) => {
  const parts = partsOf(path);
  const [scope, id, area, subarea] = parts;
  const readMethod = method === "GET" || method === "HEAD";
  const canGiveAccess = !readMethod && method !== "DELETE";
  if (
    !readMethod &&
    /^\/accounts\/[^/]+\/(?:rulesets(?:\/|$)|rules\/lists\/[^/]+\/items$)/.test(
      path,
    ) &&
    (area === "rulesets" || method === "POST" || method === "PUT")
  )
    return "Can change routing or protection across the account";
  if (
    (method === "PATCH" || method === "DELETE") &&
    /^\/(?:accounts\/[^/]+|user)\/firewall\/access_rules\/rules\/[^/]+$/.test(
      path,
    )
  )
    return "Can change protection across the account";
  if (
    !readMethod &&
    scope === "accounts" &&
    (area === "members" ||
      (area === "iam" &&
        (subarea === "user_groups" || subarea === "resource_groups")))
  )
    return "Can change who controls the Cloudflare account";
  if (/^\/accounts\/[^/]+\/images\/v1\/keys(?:\/|$)/.test(path))
    return "Cloudflare may return signing keys";
  if (parts[0] === "user" && parts[1] === "tokens")
    return "A key to the whole account";
  if (parts[0] === "accounts" && parts[2] === "tokens")
    return "A key to the whole account";
  if (parts[0] === "accounts" && parts[2] === "sso_connectors")
    return "Sets up or reveals verification for Cloudflare dashboard sign-in";
  if (
    parts.some(
      (part) =>
        part === "oauth" ||
        part.startsWith("oauth_") ||
        part.startsWith("oauth-"),
    )
  )
    return "Signing in, or the app Agent Tools itself uses";
  if (parts[0] === "subscriptions" || path === "/produce")
    return "A K2 data call needs the stream's own host";
  if (path === "/signed-url")
    return "An internal route for testing signed URLs";
  if (
    method === "GET" &&
    /^\/accounts\/[^/]+\/alerting\/v3\/destinations\/pagerduty\/connect\/[^/]+$/.test(
      path,
    )
  )
    return "Links PagerDuty using an integration key";
  if (
    method === "GET" &&
    /^\/accounts\/[^/]+\/workflows\/[^/]+\/instances\/[^/]+\/subscribe\/token$/.test(
      path,
    )
  )
    return "Creates a token for a workflow WebSocket";
  if (parts.some((part) => part === "webhook" || part === "webhooks"))
    return "Could expose or register a webhook address";
  const sharePart = parts[4];
  if (
    scope === "accounts" &&
    area === "shares" &&
    ((method === "POST" &&
      (!subarea || sharePart === "recipients" || sharePart === "resources")) ||
      (method === "PUT" &&
        (sharePart === "recipients" ||
          sharePart === "resources" ||
          sharePart === "excluded-recipients")) ||
      (method === "DELETE" && sharePart === "excluded-recipients"))
  )
    return "Gives another account access to a shared resource";
  if (
    !readMethod &&
    ((scope === "user" && (!id || id === "organizations")) ||
      (scope === "accounts" &&
        id &&
        (!area || (area === "settings" && subarea !== "ut-billing"))) ||
      (area === "access" &&
        !["tags", "policy-tests"].includes(subarea ?? "") &&
        !path.endsWith("/custom_pages/validate")))
  )
    return "Can change how people sign in or reach protected applications";
  if (
    canGiveAccess &&
    (parts.some((part) => credentialResources.has(part)) ||
      (scope === "accounts" &&
        area === "ai-gateway" &&
        parts.includes("provider_configs")) ||
      /^\/accounts\/[^/]+\/containers\/registries(?:\/|$)/.test(path) ||
      (scope === "accounts" &&
        ["cfd_tunnel", "warp_connector"].includes(area ?? "") &&
        (!subarea || parts.length === 4 || parts.at(-1) === "management")) ||
      /^\/accounts\/[^/]+\/(?:stream|media|images\/v1)\/keys(?:\/|$)/.test(
        path,
      ) ||
      /^\/accounts\/[^/]+\/(?:stream|media)\/live_inputs(?:\/|$)/.test(path) ||
      /\/(?:alerting\/v3\/destinations\/pagerduty\/connect|gateway\/audit_ssh_settings|firewall\/payload_logging\/key|token_validation\/config)(?:\/|$)/.test(
        path,
      ) ||
      /^\/accounts\/[^/]+\/realtime\/kit\/[^/]+\/meetings\/[^/]+\/participants(?:\/|$)/.test(
        path,
      ))
  )
    return "Can issue or register a credential or invitation";
  if (
    readMethod &&
    (/^\/accounts\/[^/]+\/(?:cfd_tunnel|warp_connector)\/[^/]+\/(?:management|token)(?:\/|$)/.test(
      path,
    ) ||
      (area === "access" &&
        ["identity_providers", "service_tokens"].includes(subarea ?? "")))
  )
    return "The service may return a sign-in credential";
  // The shared generator infers Reads for these actions and has no POST Write override.
  if (method === "POST") {
    if (/^\/accounts\/[^/]+\/d1\/database\/[^/]+\/export$/.test(path))
      return "Starts an export that can take the database offline and needs Writes";
    if (
      /^\/(?:accounts\/[^/]+|user)\/load_balancers\/(?:monitors|pools)\/[^/]+\/preview$/.test(
        path,
      )
    )
      return "Starts a monitor or pool preview job and needs Writes";
    if (/^\/accounts\/[^/]+\/addressing\/prefixes\/[^/]+\/validate$/.test(path))
      return "Starts an asynchronous prefix validation and needs Writes";
  }
  if (
    parts[0] === "{account_or_zone}" &&
    !hasDistinctZoneCall.has(`${method} ${parts.slice(2).join("/")}`)
  )
    return "Already described as separate account and zone calls";
  if (method === "GET") {
    if (parts.some((part) => /\}\./.test(part)))
      return "The shared runner cannot fill this dotted path template";
  }
  // The provider scopes these paths to the account, zone, or bearer-token user.
  const scoped =
    scope === "user" ||
    ((scope === "accounts" || scope === "zones") && (id || readMethod)) ||
    (scope === "{account_or_zone}" && id);
  if (!scoped)
    return "The route has no proof of a connected Cloudflare account";
  return undefined;
};
