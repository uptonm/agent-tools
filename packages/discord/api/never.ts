import type { ApiConfig } from "@agent-tools/internal/api";

/**
 * Changes to the bot that Agent Tools signs in with, and Discord's public
 * OAuth keys. Research marked these three as never.
 */
export const never: ApiConfig["never"] = ({ method, path }) => {
  if (method === "PATCH" && path === "/applications/@me")
    return "changes the bot's own application";
  if (method === "PATCH" && path === "/users/@me")
    return "changes the bot's own user";
  if (method === "GET" && path === "/oauth2/keys")
    return "the bot's OAuth public keys";
  return undefined;
};
