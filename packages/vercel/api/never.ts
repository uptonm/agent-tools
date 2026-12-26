import type { ApiConfig } from "@agent-tools/internal/api";

/** His own keys, the sign-in exchange, and deleting the account he signs in with. */
export const never: ApiConfig["never"] = ({ method, path }) => {
  if (
    path === "/v1/integrations/sso/token" ||
    path === "/v2/oauth/access_token"
  )
    return "the sign-in exchange, which would sign in as you";
  if (method === "POST" && /^\/v1\/connect\/token\/[^/]+$/.test(path))
    return "issues a connector access token as the signed-in requester";
  if (
    method === "POST" &&
    /^\/v1\/installations\/[^/]+\/credentials\/(?:rotate|revoke)$/.test(path)
  )
    return "can change the credential Agent Tools signs in with";
  if (/^\/v\d+\/user\/tokens(?:\/|$)/.test(path))
    return "a key to the whole account";
  if (method === "DELETE" && path === "/v1/user")
    return "the account that you sign in with";
  if (
    method === "GET" &&
    /^\/(?:v1\/(?:log-)?drains(?:\/[^/]+)?|v2\/integrations\/log-drains)$/.test(
      path,
    )
  )
    return "can return drain endpoints, authentication headers and signing secrets";
  if (path === "/v2/" || path.endsWith("/"))
    return "the runner refuses a path with an empty part";
  return undefined;
};
