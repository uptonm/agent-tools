import type { ApiConfig, ApiGroup } from "@agent-tools/internal/api";

export const groups: readonly ApiGroup[] = [
  {
    name: "discord/messages",
    label: "Messages",
    careful: "Others see it",
  },
  {
    name: "discord/reactions",
    label: "Reactions",
    careful: "Others see it",
  },
  { name: "discord/pins", label: "Pins", careful: "Others see it" },
  { name: "discord/polls", label: "Polls", careful: "Others see it" },
  {
    name: "discord/channels",
    label: "Channels",
    careful: "Others see it",
  },
  {
    name: "discord/threads",
    label: "Threads",
    careful: "Others see it",
  },
  {
    name: "discord/permissions",
    label: "Who may do what in a channel",
    careful: "Changes who gets in",
    note: "Can make somebody an admin, or lock the owner out.",
  },
  {
    name: "discord/access",
    label: "Server access and onboarding",
    careful: "Changes who gets in",
  },
  {
    name: "discord/roles",
    label: "Roles",
    careful: "Changes who gets in",
    note: "Can make somebody an admin, or lock the owner out.",
  },
  {
    name: "discord/members",
    label: "Members",
    careful: "Changes who gets in",
  },
  {
    name: "discord/bans",
    label: "Bans and prune",
    careful: "Changes who gets in",
  },
  {
    name: "discord/invites",
    label: "Invitations",
    careful: "Lets somebody in",
  },
  {
    name: "discord/webhooks",
    label: "Webhooks",
    careful: "Makes a key",
    note: "A webhook address lets anybody post as anybody.",
  },
  {
    name: "discord/moderation",
    label: "Auto-moderation and incidents",
    careful: "Changes protection",
    mostIs: "ask",
    note: "No Allow here. These calls can turn off what protects the server.",
  },
  {
    name: "discord/server",
    label: "The server itself",
    careful: "Others see it",
  },
  {
    name: "discord/emojis",
    label: "Emoji, stickers and sounds",
    careful: "Others see it",
  },
  {
    name: "discord/events",
    label: "Scheduled events",
    careful: "Others see it",
  },
  {
    name: "discord/voice",
    label: "Voice and stage",
    careful: "Others see it",
  },
  {
    name: "discord/direct-messages",
    label: "Private messages",
    careful: "Sends to other people",
    note: "Goes outside the one server that was connected.",
  },
  {
    name: "discord/commands",
    label: "Commands, buttons and interactions",
    careful: "May go live",
  },
  {
    name: "discord/application",
    label: "The application",
    careful: "Changes the bot's application",
  },
  { name: "discord/user", label: "The bot's user and gateway" },
  {
    name: "discord/monetization",
    label: "Selling and entitlements",
    careful: "Can cost money",
  },
  {
    name: "discord/lobbies",
    label: "Lobbies",
    careful: "Others see it",
  },
  {
    name: "discord/partner",
    label: "Partner SDK",
    careful: "Makes a key",
  },
];

const has = (path: string, part: string) =>
  path.split("/").filter(Boolean).includes(part);

export const group: ApiConfig["group"] = ({ method, path }) => {
  if (path.startsWith("/lobbies")) return "discord/lobbies";
  if (path.startsWith("/partner-sdk")) return "discord/partner";
  if (path.startsWith("/skus")) return "discord/monetization";
  if (path.startsWith("/invites")) return "discord/invites";
  if (path.startsWith("/webhooks")) return "discord/webhooks";
  if (path.startsWith("/interactions")) return "discord/commands";
  if (path.startsWith("/oauth2") || path.startsWith("/gateway"))
    return "discord/user";
  if (
    path.startsWith("/stickers") ||
    path.startsWith("/sticker-packs") ||
    path.startsWith("/soundboard-default-sounds")
  )
    return "discord/emojis";
  if (path.startsWith("/voice") || path.startsWith("/stage-instances"))
    return "discord/voice";
  if (path.startsWith("/applications")) {
    if (has(path, "permissions")) return "discord/permissions";
    if (has(path, "commands")) return "discord/commands";
    if (has(path, "emojis")) return "discord/emojis";
    if (has(path, "entitlements")) return "discord/monetization";
    return "discord/application";
  }
  if (path.startsWith("/users")) {
    if (path === "/users/@me/channels" || has(path, "role-connection"))
      return path.includes("role-connection")
        ? "discord/roles"
        : "discord/direct-messages";
    if (has(path, "entitlements")) return "discord/monetization";
    return "discord/user";
  }
  if (path.startsWith("/guilds/templates")) return "discord/server";
  if (path.startsWith("/guilds/")) {
    if (method === "PATCH" && /^\/guilds\/[^/]+$/.test(path))
      return "discord/moderation";
    if (has(path, "onboarding") || has(path, "welcome-screen"))
      return "discord/access";
    if (has(path, "messages") && has(path, "search")) return "discord/messages";
    if (has(path, "channels") || path.endsWith("/channels"))
      return "discord/channels";
    if (has(path, "threads")) return "discord/threads";
    if (has(path, "roles") || has(path, "permissions"))
      return has(path, "permissions") ? "discord/permissions" : "discord/roles";
    if (
      has(path, "members") ||
      has(path, "requests") ||
      path.endsWith("/members/@me")
    )
      return "discord/members";
    if (has(path, "bans") || has(path, "bulk-ban") || has(path, "prune"))
      return "discord/bans";
    if (has(path, "invites") || has(path, "vanity-url"))
      return "discord/invites";
    if (has(path, "webhooks") || has(path, "integrations"))
      return "discord/webhooks";
    if (
      has(path, "auto-moderation") ||
      has(path, "incident-actions") ||
      has(path, "audit-logs")
    )
      return "discord/moderation";
    if (
      has(path, "emojis") ||
      has(path, "stickers") ||
      has(path, "soundboard-sounds")
    )
      return "discord/emojis";
    if (has(path, "scheduled-events")) return "discord/events";
    if (has(path, "voice-states") || has(path, "regions"))
      return "discord/voice";
    return "discord/server";
  }
  if (path.startsWith("/channels/")) {
    if (has(path, "webhooks") || has(path, "invites"))
      return has(path, "webhooks") ? "discord/webhooks" : "discord/invites";
    if (has(path, "permissions")) return "discord/permissions";
    if (has(path, "polls")) return "discord/polls";
    if (has(path, "reactions")) return "discord/reactions";
    if (has(path, "pins")) return "discord/pins";
    if (
      has(path, "threads") ||
      has(path, "thread-members") ||
      path.includes("/threads/")
    )
      return "discord/threads";
    if (has(path, "recipients")) return "discord/direct-messages";
    if (has(path, "voice-status") || has(path, "send-soundboard-sound"))
      return has(path, "send-soundboard-sound")
        ? "discord/emojis"
        : "discord/voice";
    if (has(path, "messages") || has(path, "typing") || has(path, "followers"))
      return "discord/messages";
    return "discord/channels";
  }
  throw new Error(`No Discord group for ${path}.`);
};
