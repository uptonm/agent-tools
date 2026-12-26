import type { ApiConfig } from "@agent-tools/internal/api";
import { group, groups } from "./groups";
import { never } from "./never";
import ours from "./ours.json";

export const config: ApiConfig = {
  url: "https://raw.githubusercontent.com/discord/discord-api-spec/860a27080be053cf05dc1a7f810eec5e0631ef43/specs/openapi.json",
  groups,
  group,
  never,
  input: ({ method, path }, input) => {
    if (path === "/users/@me/channels")
      return input.name === "recipient_id"
        ? { ...input, type: "string", required: true }
        : undefined;
    if (
      path === "/guilds/{guild_id}/members/{user_id}" &&
      (method === "PUT" || method === "PATCH") &&
      input.name === "roles"
    )
      return undefined;
    if (
      (input.name === "code" && path.startsWith("/invites/")) ||
      input.name === "override_event_webhooks_url"
    )
      return { ...input, secret: true };
    return input;
  },
  bodySecret: (_, name) => name === "override_event_webhooks_url",
  careful: ({ method, path }) => {
    if (method === "POST" && /^\/channels\/[^/]+\/invites$/.test(path))
      return "Changes who gets in";
    if (
      (method === "PATCH" && /^\/guilds\/[^/]+$/.test(path)) ||
      /\/(?:auto-moderation|incident-actions)(?:\/|$)/.test(path)
    )
      return "Changes protection";
    return undefined;
  },
  ours: ours as ApiConfig["ours"],
};
