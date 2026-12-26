import type { ApiRoute } from "@agent-tools/internal/api";

// Fields whose meaning depends on the Cloudflare endpoint. The shared filter
// already recognizes passwords, API tokens, tunnel_secret, and private keys.
const bodyFields: readonly (readonly [RegExp, readonly string[]])[] = [
  [
    /\/workers\/(?:scripts|workers|dispatch)\//,
    ["text", "key_base64", "key_jwk", "jwt"],
  ],
  [/\/workers\/observability\/destinations\b/, ["headers", "replaceHeaders"]],
  [/\/(?:pages\/projects|secrets_store|environment_variables)\b/, ["value"]],
  [/\/settings\/zaraz\//, ["value", "debugKey"]],
  [/\/custom_hostnames\b/, ["custom_key"]],
  [/\/firewall\/payload_logging\/key$/, ["key"]],
  [/\/token_validation\/config\b/, ["k"]],
  [/\/(?:cni|magic)\//, ["md5_key", "pairing_key"]],
  [/\/sippy$/, ["accountKey"]],
  [/\/(?:registrar|registrar-sandbox)\b/, ["auth_code", "authCode"]],
  [/\/(?:logpush|pcaps)\//, ["destination_conf", "ownership_challenge"]],
  [/\/containers\/registries\b/, ["auth"]],
  [/\/access\/apps\b/, ["authentication"]],
  [/\/vuln_scanner\/credential_sets\b/, ["value"]],
  [/\/payment-methods\b/, ["payment_nonce", "device_data"]],
  [/\/gateway\/audit_ssh_settings\b/, ["seed"]],
  [
    /\/(?:stream|media)\/(?:live_inputs|[^/]+\/token)\b/,
    ["streamKey", "stream_key", "url", "pem"],
  ],
  [/\/ai-gateway\//, ["headers"]],
  [
    /\/(?:browser-run|browser-rendering)\//,
    ["cookies", "headers", "setExtraHTTPHeaders"],
  ],
  [/\/ai\/run\b/, ["extraHeaders"]],
  [/\/urlscanner\//, ["customHeaders"]],
  [/\/request-tracer\//, ["headers"]],
  [/\/(?:rulesets|rate_limits)\b/, ["headers"]],
  [/\/(?:load_balancers|healthchecks)\b/, ["header"]],
  [/\/webhooks?\b/, ["headers", "url"]],
];

export const bodySecret = ({ path }: ApiRoute, name: string): boolean =>
  bodyFields.some(([route, names]) => route.test(path) && names.includes(name));

/** Cloudflare's signed links and the values of stored variables. */
export function secretField(path: string, name: string): boolean {
  if (["signed_url", "signedUrl", "webhook_url", "webhookUrl"].includes(name))
    return true;
  if (
    /\/(?:stream|media)\/live_inputs\b/.test(path) &&
    /^(?:stream_?key|url)$/i.test(name)
  )
    return true;
  if (bodySecret({ method: "GET", path }, name)) return true;
  if (name !== "value") return false;
  return /\/(?:pages\/projects|workers\/(?:scripts|workers|dispatch)|secrets_store|environment_variables)\b/.test(
    path,
  );
}
