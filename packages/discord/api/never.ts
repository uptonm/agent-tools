import type { ApiConfig } from "@agent-tools/internal/api";

const partnerSignIn =
  /^\/partner-sdk\/(?:token|provisional-accounts\/unmerge)(?:\/bot)?$/;

export const never: ApiConfig["never"] = ({ method, path }) => {
  if (method === "PATCH" && /^\/applications\/[^/]+$/.test(path))
    return "changes the application the bot signs in with";
  if (method === "PATCH" && path === "/users/@me")
    return "changes the bot's own user";
  if (method === "GET" && path === "/oauth2/keys")
    return "the bot's OAuth public keys";
  if (method === "POST" && partnerSignIn.test(path))
    return "signs in or changes how a provisional account signs in";
  return undefined;
};
