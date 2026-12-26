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

const repeatedRadarDimensions = new Set([
  "ai/inference",
  "attacks/layer3",
  "email/routing",
  "email/security",
]);

export const never: ApiConfig["never"] = ({ method, path }) => {
  const parts = partsOf(path);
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
    const radar =
      /^\/radar\/(.+)\/(?:summary|timeseries_groups)\/\{dimension\}$/.exec(
        path,
      );
    if (radar?.[1] && repeatedRadarDimensions.has(radar[1]))
      return "Already described as a fixed route for each dimension";
    if (parts.some((part) => /\}\./.test(part)))
      return "The shared runner cannot fill this dotted path template";
  }
  return undefined;
};
