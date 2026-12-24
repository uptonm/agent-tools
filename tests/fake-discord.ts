/**
 * Stands in for Discord: importing this answers discord.com from memory.
 * Its refusals are the ones in Discord's docs.
 */
export const FAKE_BOT_TOKEN = "fake-bot-token";
/** Works, but can't read what people write. */
export const FAKE_BLIND_BOT_TOKEN = "fake-blind-bot-token";
/** Works too, but it's another app's. */
export const OTHER_BOT_TOKEN = "other-bot-token";
export const FAKE_DISCORD_APP = {
  clientId: "600000000000000001",
  clientSecret: "fake-discord-client-secret",
  botToken: FAKE_BOT_TOKEN,
};
/** What Discord sends along with the server. It must never be kept. */
export const FAKE_USER_TOKEN = "fake-discord-user-token";
export const FAKE_GUILD = "100000000000000001";
export const GENERAL = "200000000000000001";
/** Another user's server, with the same bot in it. */
export const OTHER_GUILD = "100000000000000002";
export const OTHER_CHANNEL = "200000000000000005";
/** The bot's direct messages with someone. */
export const DIRECT_MESSAGES = "200000000000000006";
/** The bot knows this channel is there, but can't see into it. */
export const PRIVATE = "200000000000000002";

const channels = [
  { id: GENERAL, type: 0, name: "general", topic: "Anything" },
  { id: PRIVATE, type: 0, name: "private" },
  { id: "200000000000000003", type: 2, name: "Voice" },
  { id: "200000000000000004", type: 4, name: "A category" },
];

const otherChannels = [{ id: OTHER_CHANNEL, type: 0, name: "secret-plans" }];

/** The channels that the bot can use, and their servers. */
const usable: Record<string, { guild_id?: string }> = {
  [GENERAL]: { guild_id: FAKE_GUILD },
  [OTHER_CHANNEL]: { guild_id: OTHER_GUILD },
  [DIRECT_MESSAGES]: {},
};

interface Message {
  id: string;
  channel_id: string;
  author: { id: string; username: string };
  content: string;
  timestamp: string;
  /** Not in Discord's answer: who would have been notified. */
  notified: string[];
}

let lastId = 300000000000000000n;
/** By channel, oldest first. */
const messages = new Map<string, Message[]>();
const messagesIn = (channelId: string) => messages.get(channelId) ?? [];

function add(
  channelId: string,
  username: string,
  content: string,
  notified: string[] = [],
) {
  const earlier = messagesIn(channelId);
  const message = {
    id: String(++lastId),
    channel_id: channelId,
    author: { id: "400000000000000001", username },
    content,
    timestamp: `2026-06-30T00:00:0${earlier.length % 10}.000000+00:00`,
    notified,
  };
  messages.set(channelId, [...earlier, message]);
  return message;
}
add(GENERAL, "ada", "First");
add(GENERAL, "sam", "Second");
add(GENERAL, "ada", "Third");
add(OTHER_CHANNEL, "eve", "The plan");
add(DIRECT_MESSAGES, "ada", "Only for the bot");

/** Discord notifies all of these unless `allowed_mentions` leaves them out. */
const MENTIONS = {
  everyone: /@(everyone|here)/,
  roles: /<@&\d+>/,
  users: /<@\d+>/,
};

function send(
  channelId: string,
  body: { content?: string; allowed_mentions?: { parse: string[] } },
) {
  const { content = "", allowed_mentions } = body;
  const allowed = allowed_mentions?.parse ?? Object.keys(MENTIONS);
  const notified = Object.entries(MENTIONS)
    .filter(([kind, form]) => allowed.includes(kind) && form.test(content))
    .map(([kind]) => kind);
  return add(channelId, "bot", content, notified);
}

/**
 * The user adds the bot to a server on Discord's page. Returns what Discord
 * then sends back. The code says what it's for, because the page is opened in
 * another process than the one that takes the code.
 */
export function addBot(
  page: URL,
  guildId: string = FAKE_GUILD,
): Record<string, string> {
  const asked = Object.fromEntries(page.searchParams);
  const { client_id, scope = "", redirect_uri, state = "" } = asked;
  if (
    page.origin + page.pathname !== "https://discord.com/oauth2/authorize" ||
    client_id !== FAKE_DISCORD_APP.clientId ||
    asked.response_type !== "code" ||
    // View Channels, Send Messages and Read Message History.
    asked.permissions !== "68608" ||
    !scope.split(" ").includes("bot") ||
    // Only then does Discord send a code.
    scope === "bot"
  ) {
    throw new Error("Discord doesn't know what this page is for.");
  }
  const code = btoa(
    JSON.stringify({ guildId, redirect_uri, nonce: crypto.randomUUID() }),
  );
  return {
    code,
    state,
    guild_id: guildId,
    permissions: "68608",
    iss: "https://discord.com",
  };
}

const usedCodes = new Set<string>();

function giveToken(request: Request, form: URLSearchParams) {
  const { clientId, clientSecret } = FAKE_DISCORD_APP;
  const no = (status: number, error: string) =>
    Response.json({ error }, { status });
  if (
    request.headers.get("authorization") !==
    `Basic ${btoa(`${clientId}:${clientSecret}`)}`
  ) {
    return no(401, "invalid_client");
  }
  const token = {
    access_token: FAKE_USER_TOKEN,
    token_type: "Bearer",
    expires_in: 604800,
    scope: form.get("scope") ?? "bot identify",
  };
  if (form.get("grant_type") === "client_credentials") {
    return Response.json(token);
  }
  const code = form.get("code") ?? "";
  try {
    const { guildId, redirect_uri } = JSON.parse(atob(code));
    if (usedCodes.has(code) || redirect_uri !== form.get("redirect_uri")) {
      return no(400, "invalid_grant");
    }
    usedCodes.add(code);
    const guild = { id: guildId, name: "Home", owner_id: "1" };
    return Response.json({ ...token, refresh_token: FAKE_USER_TOKEN, guild });
  } catch {
    return no(400, "invalid_grant");
  }
}

const refuse = (status: number, code: number, message: string) =>
  Response.json({ code, message }, { status });

const realFetch = globalThis.fetch;

async function fakeFetch(
  input: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  const request = new Request(input, init);
  const { host, pathname, searchParams } = new URL(request.url);
  if (host !== "discord.com") return realFetch(input, init);
  if (pathname === "/api/v10/oauth2/token") {
    return giveToken(request, new URLSearchParams(await request.text()));
  }
  const bot = request.headers.get("authorization")?.replace(/^Bot /, "") ?? "";
  const BOTS = [FAKE_BOT_TOKEN, FAKE_BLIND_BOT_TOKEN, OTHER_BOT_TOKEN];
  if (!BOTS.includes(bot)) {
    return refuse(401, 0, "401: Unauthorized");
  }
  const [what, id, list] = pathname.replace("/api/v10/", "").split("/");
  if (what === "applications") {
    const flags = bot === FAKE_BOT_TOKEN ? 1 << 19 : 0;
    const id = bot === OTHER_BOT_TOKEN ? "7" : FAKE_DISCORD_APP.clientId;
    return Response.json({ id, name: "home-bot", flags });
  }
  if (what === "guilds") {
    if (id !== FAKE_GUILD && id !== OTHER_GUILD) {
      return refuse(404, 10004, "Unknown Guild");
    }
    if (list) {
      return Response.json(id === FAKE_GUILD ? channels : otherChannels);
    }
    return Response.json({ id, name: "Home", owner_id: "1" });
  }
  if (id === PRIVATE) return refuse(403, 50001, "Missing Access");
  const channel = usable[id ?? ""];
  if (!id || !channel) return refuse(404, 10003, "Unknown Channel");
  if (!list) return Response.json({ id, ...channel });
  if (request.method === "POST") {
    const { notified: _, ...sent } = send(id, await request.json());
    return Response.json(sent);
  }
  const newestFirst = messagesIn(id).toReversed();
  return Response.json(
    newestFirst.slice(0, Number(searchParams.get("limit") ?? 50)),
  );
}

globalThis.fetch = Object.assign(fakeFetch, realFetch);

/** For tests in the same process: a channel's latest message and who it notified. */
export const lastMessage = (channelId: string = GENERAL) =>
  messagesIn(channelId).at(-1);
/** In all channels together. */
export const countMessages = () => [...messages.values()].flat().length;
