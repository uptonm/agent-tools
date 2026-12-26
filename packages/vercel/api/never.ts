import type { ApiConfig } from "@agent-tools/internal/api";

/** His own keys, the sign-in exchange, and deleting the account he signs in with. */
export const never: ApiConfig["never"] = ({ method, path }) => {
  if (path === "/v1/integrations/sso/token")
    return "the sign-in exchange, which would sign in as you";
  if (/^\/v\d+\/user\/tokens(?:\/|$)/.test(path))
    return "a key to the whole account";
  if (method === "DELETE" && path === "/v1/user")
    return "the account that you sign in with";
  if (path === "/v2/" || path.endsWith("/"))
    return "the runner refuses a path with an empty part";
  return undefined;
};
