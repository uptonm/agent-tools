import type { ApiConfig } from "@agent-tools/internal/api";

const harmless = new Set([
  "/gateway",
  "/gateway/bot",
  "/soundboard-default-sounds",
  "/sticker-packs",
  "/users/@me",
  "/voice/regions",
]);

export const never: ApiConfig["never"] = ({ method, path }) => {
  if (method === "DELETE" && path.startsWith("/users/@me/guilds/"))
    return "can remove the bot from the connected server";
  if (
    method === "DELETE" &&
    /^\/guilds\/[^/]+\/integrations\/[^/]+$/.test(path)
  )
    return "can delete the bot's own integration";
  if (method === "PATCH" && /^\/guilds\/[^/]+\/members\/@me$/.test(path))
    return "changes the bot's own server profile";
  if (/^\/applications\/[^/]+\/guilds\/[^/]+\/commands(?:\/|$)/.test(path))
    return method === "GET" ? undefined : "changes the bot's own commands";
  if (
    method === "GET" &&
    (harmless.has(path) || /^\/sticker-packs\/[^/]+$/.test(path))
  )
    return undefined;
  if (
    /^\/(?:guilds|channels|webhooks|invites|stage-instances)\/[^/]+/.test(path)
  )
    return undefined;
  if (method === "GET" && /^\/users\/@me\/guilds\/[^/]+\/member$/.test(path))
    return undefined;
  if (
    method === "POST" &&
    (path === "/stage-instances" || path === "/users/@me/channels")
  )
    return undefined;
  return "reaches past the connected server";
};
