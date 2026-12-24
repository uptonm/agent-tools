/**
 * Stands in for Discord: importing this answers discord.com from memory.
 * Its refusals are the ones in Discord's docs.
 */
export const FAKE_BOT_TOKEN = "fake-bot-token";
/** Works, but can't read what people write. */
export const FAKE_BLIND_BOT_TOKEN = "fake-blind-bot-token";
/** Works too, but it's another app's. */
export const OTHER_BOT_TOKEN = "other-bot-token";
/** From when the bot could only look and send messages. */
export const FAKE_OLD_BOT_TOKEN = "fake-old-bot-token";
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
export const CATEGORY = "200000000000000004";
export const FORUM = "200000000000000007";
/** Two categories with the same name. */
export const TWINS = ["200000000000000008", "200000000000000009"] as const;
export const THREAD = "200000000000000010";
export const ARCHIVED_THREAD = "200000000000000011";
export const OTHER_THREAD = "200000000000000012";
/** The bot's own message, and somebody else's. Both answer to a change, and stay as they are: every call in connector-cases.ts is made twice. */
export const STEADY_OWN = "300000000000000001";
export const STEADY = "300000000000000002";
/** Somebody else's too, and pinned. */
export const STEADY_PINNED = "300000000000000003";

/**
 * Manage Channels, Add Reactions, View Channels, Send Messages, Embed Links,
 * Attach Files, Read Message History, Mention Everyone, Manage Threads, Create
 * Public Threads, Send Messages in Threads and Pin Messages.
 */
const FAKE_PERMISSIONS = "2252126231448656";

const ADA = { id: "400000000000000001", username: "ada" };
const SAM = { id: "400000000000000002", username: "sam" };
const BOT = { id: "400000000000000009", username: "home-bot" };

interface Channel {
  id: string;
  type: number;
  name?: string;
  topic?: string | null;
  parent_id?: string | null;
  guild_id?: string;
  thread_metadata?: {
    archived: boolean;
    locked: boolean;
    archive_timestamp: string;
  };
  message_count?: number;
}

const thread = (id: string, parent_id: string, name: string) => ({
  id,
  type: 11,
  name,
  parent_id,
  message_count: 3,
  thread_metadata: {
    archived: id === ARCHIVED_THREAD,
    locked: false,
    archive_timestamp: "2026-06-29T00:00:00.000000+00:00",
  },
});

const channels: Channel[] = [
  ...[
    {
      id: GENERAL,
      type: 0,
      name: "general",
      topic: "Anything",
      parent_id: CATEGORY,
    },
    { id: PRIVATE, type: 0, name: "private" },
    { id: "200000000000000003", type: 2, name: "Voice" },
    { id: CATEGORY, type: 4, name: "A category" },
    { id: FORUM, type: 15, name: "ideas" },
    ...TWINS.map((id) => ({ id, type: 4, name: "Twin" })),
    thread(THREAD, GENERAL, "Plans"),
    thread(ARCHIVED_THREAD, GENERAL, "Old plans"),
  ].map((channel) => ({ ...channel, guild_id: FAKE_GUILD })),
  ...[
    { id: OTHER_CHANNEL, type: 0, name: "secret-plans" },
    thread(OTHER_THREAD, OTHER_CHANNEL, "Secret thread"),
  ].map((channel) => ({ ...channel, guild_id: OTHER_GUILD })),
  { id: DIRECT_MESSAGES, type: 1 },
];
const isThread = ({ type }: Channel) => type === 10 || type === 11;

interface Message {
  id: string;
  type: number;
  channel_id: string;
  author: { id: string; username: string };
  content: string;
  timestamp: string;
  edited_timestamp: string | null;
  pinned: boolean;
  attachments: { id: string; filename: string; url: string }[];
  reactions: {
    count: number;
    me: boolean;
    emoji: { id: string | null; name: string };
  }[];
  message_reference?: { message_id: string };
  /** Not in Discord's answer: who would have been notified. */
  notified: string[];
}

let lastId = 300000000000001000n;
const newId = () => String(++lastId);
/** By channel, oldest first. */
const messages = new Map<string, Message[]>();
const messagesIn = (channelId: string) => messages.get(channelId) ?? [];

function add(
  channel_id: string,
  author: Message["author"],
  content: string,
  more: Partial<Message> = {},
): Message {
  const earlier = messagesIn(channel_id);
  const message = {
    id: newId(),
    type: more.message_reference ? 19 : 0,
    channel_id,
    author,
    content,
    timestamp: `2026-06-30T00:00:0${earlier.length % 10}.000000+00:00`,
    edited_timestamp: null,
    pinned: false,
    attachments: [],
    reactions: [],
    notified: [],
    ...more,
  };
  messages.set(channel_id, [...earlier, message]);
  return message;
}
add(THREAD, BOT, "Steady, from the bot", { id: STEADY_OWN });
add(THREAD, ADA, "Steady, from Ada", { id: STEADY });
add(THREAD, ADA, "Pinned, from Ada", { id: STEADY_PINNED, pinned: true });
add(GENERAL, ADA, "First");
add(GENERAL, SAM, "Second");
add(GENERAL, ADA, "Third");
add(OTHER_CHANNEL, { id: "400000000000000003", username: "eve" }, "The plan");
add(DIRECT_MESSAGES, ADA, "Only for the bot");

/** Discord notifies all of these unless `allowed_mentions` leaves them out. */
const MENTIONS = {
  everyone: /@(everyone|here)/,
  roles: /<@&\d+>/,
  users: /<@\d+>/,
};

interface Sent {
  content?: string;
  allowed_mentions?: { parse: string[]; replied_user?: boolean };
  message_reference?: { message_id: string };
}

function send(channelId: string, body: Sent, files: File[] = []) {
  const { content = "", allowed_mentions, message_reference } = body;
  const allowed = allowed_mentions?.parse ?? Object.keys(MENTIONS);
  const notified = Object.entries(MENTIONS)
    .filter(([kind, form]) => allowed.includes(kind) && form.test(content))
    .map(([kind]) => kind);
  if (message_reference && (allowed_mentions?.replied_user ?? true)) {
    notified.push("author");
  }
  const attachments = files.map(({ name, size }) => ({
    id: newId(),
    filename: name,
    url: `https://cdn.discordapp.com/attachments/${name}?size=${size}`,
  }));
  return add(channelId, BOT, content, {
    notified,
    attachments,
    ...(message_reference && { message_reference }),
  });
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
    asked.permissions !== FAKE_PERMISSIONS ||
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
    permissions: FAKE_PERMISSIONS,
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

const NOTHING = () => new Response(null, { status: 204 });
const unknown = {
  channel: () => refuse(404, 10003, "Unknown Channel"),
  message: () => refuse(404, 10008, "Unknown Message"),
};
const shown = ({ notified: _, ...message }: Message) => message;

/** What was changed, for tests in the same process. */
export const changes: { method: string; path: string; body?: unknown }[] = [];

const byNewest = (first: { id: string }, second: { id: string }) =>
  Number(BigInt(second.id) - BigInt(first.id));

function answerGuild(
  request: Request,
  path: string[],
  body: Record<string, string>,
) {
  const [id = "", what, which] = path;
  if (id !== FAKE_GUILD && id !== OTHER_GUILD) {
    return refuse(404, 10004, "Unknown Guild");
  }
  const inside = channels.filter(({ guild_id }) => guild_id === id);
  if (what === "threads" && which === "active") {
    const threads = inside.filter(
      (each) => isThread(each) && !each.thread_metadata?.archived,
    );
    return Response.json({ threads: threads.toSorted(byNewest), members: [] });
  }
  if (what === "emojis") {
    return Response.json([
      { id: "77", name: "party", animated: true, available: true },
      { id: "78", name: "gone", animated: false, available: false },
      { id: "79", name: "cat", animated: false, available: true },
    ]);
  }
  if (what !== "channels") {
    return Response.json({ id, name: "Home", owner_id: "1" });
  }
  if (request.method === "GET") {
    return Response.json(inside.filter((each) => !isThread(each)));
  }
  const { name = "", topic, parent_id } = body;
  const created = {
    id: newId(),
    type: 0,
    name: name.toLowerCase().replaceAll(" ", "-"),
    topic: topic ?? null,
    parent_id: parent_id ?? null,
    guild_id: id,
  };
  channels.push(created);
  return Response.json(created, { status: 201 });
}

function startThread(channel: Channel, body: Record<string, unknown>) {
  const created = {
    ...thread(newId(), channel.id, String(body.name)),
    guild_id: channel.guild_id ?? "",
    message_count: 0,
  };
  if (channel.type === 15) {
    if (!body.message) return refuse(400, 50035, "Invalid Form Body");
    channels.push(created);
    send(created.id, body.message as Sent);
    return Response.json(created, { status: 201 });
  }
  // Without a type, Discord makes a private one.
  if (body.type !== 11 && body.type !== undefined) {
    return refuse(400, 50035, "Invalid Form Body");
  }
  channels.push(created);
  return Response.json(created, { status: 201 });
}

function answerPins(channelId: string, messageId: string, method: string) {
  const message = messagesIn(channelId).find(({ id }) => id === messageId);
  if (method === "GET") {
    const items = messagesIn(channelId)
      .filter(({ pinned }) => pinned)
      .map((each) => ({
        pinned_at: "2026-07-01T00:00:00.000000+00:00",
        message: shown(each),
      }));
    return Response.json({ items, has_more: false });
  }
  if (!message) return unknown.message();
  const isSteady = [STEADY, STEADY_PINNED].includes(message.id);
  if (!isSteady) message.pinned = method === "PUT";
  return NOTHING();
}

function answerMessage(
  request: Request,
  message: Message,
  path: string[],
  body: Record<string, string>,
) {
  const [what, emoji = "", who] = path;
  const { method } = request;
  const isSteady = message.id === STEADY || message.id === STEADY_OWN;
  if (what === "reactions") {
    const [name = "", id = null] = decodeURIComponent(emoji).split(":");
    if (who !== "@me") return refuse(403, 50013, "Missing Permissions");
    if (/^\w+$/.test(name) && !id) return refuse(400, 10014, "Unknown Emoji");
    message.reactions = message.reactions.filter(
      (each) => each.emoji.name !== name,
    );
    if (method === "PUT") {
      message.reactions.push({ count: 1, me: true, emoji: { id, name } });
    }
    return NOTHING();
  }
  if (method === "GET") return Response.json(shown(message));
  if (message.author !== BOT) {
    return method === "PATCH"
      ? refuse(403, 50005, "Cannot edit a message authored by another user")
      : refuse(403, 50013, "Missing Permissions");
  }
  if (method === "DELETE") {
    if (!isSteady) {
      const left = messagesIn(message.channel_id).filter(
        (each) => each !== message,
      );
      messages.set(message.channel_id, left);
    }
    return NOTHING();
  }
  const edited = {
    ...message,
    content: body.content ?? "",
    edited_timestamp: "2026-07-02T00:00:00.000000+00:00",
  };
  if (!isSteady) Object.assign(message, edited);
  return Response.json(shown(edited));
}

function answerChannel(
  request: Request,
  path: string[],
  body: Record<string, string>,
  files: File[],
) {
  const [id = "", list, item = "", ...rest] = path;
  const { method } = request;
  if (id === PRIVATE) return refuse(403, 50001, "Missing Access");
  const channel = channels.find((each) => each.id === id);
  if (!channel) return unknown.channel();
  if (!list) {
    if (method === "GET") return Response.json(channel);
    const { archived, locked, ...others } = body;
    const metadata = channel.thread_metadata;
    const updated = {
      ...channel,
      ...others,
      ...(metadata && {
        thread_metadata: {
          ...metadata,
          ...(archived !== undefined && { archived: Boolean(archived) }),
          ...(locked !== undefined && { locked: Boolean(locked) }),
        },
      }),
    };
    // These two stay as they are, because every call in connector-cases.ts is made twice.
    if (id !== GENERAL && id !== THREAD) Object.assign(channel, updated);
    return Response.json(updated);
  }
  if (list === "threads") {
    if (item !== "archived") return startThread(channel, body);
    const threads = channels.filter(
      (each) => each.parent_id === id && each.thread_metadata?.archived,
    );
    return Response.json({ threads, members: [], has_more: false });
  }
  if (item === "pins") return answerPins(id, rest[0] ?? "", method);
  const { searchParams } = new URL(request.url);
  if (!item && method === "GET") {
    const before = searchParams.get("before");
    const found = messagesIn(id)
      .filter((each) => !before || BigInt(each.id) < BigInt(before))
      .toReversed();
    const limit = Number(searchParams.get("limit") ?? 50);
    return Response.json(found.slice(0, limit).map(shown));
  }
  if (!item) return Response.json(shown(send(id, body, files)));
  const message = messagesIn(id).find((each) => each.id === item);
  if (!message) return unknown.message();
  if (rest[0] === "threads") return startThread(channel, body);
  return answerMessage(request, message, rest, body);
}

const realFetch = globalThis.fetch;

async function fakeFetch(
  input: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  const request = new Request(input, init);
  const { host, pathname } = new URL(request.url);
  if (host !== "discord.com") return realFetch(input, init);
  if (pathname === "/api/v10/oauth2/token") {
    return giveToken(request, new URLSearchParams(await request.text()));
  }
  const bot = request.headers.get("authorization")?.replace(/^Bot /, "") ?? "";
  const BOTS = [
    FAKE_BOT_TOKEN,
    FAKE_BLIND_BOT_TOKEN,
    FAKE_OLD_BOT_TOKEN,
    OTHER_BOT_TOKEN,
  ];
  if (!BOTS.includes(bot)) {
    return refuse(401, 0, "401: Unauthorized");
  }
  const { method } = request;
  const type = request.headers.get("content-type") ?? "";
  let body = {};
  let files: File[] = [];
  if (type.startsWith("multipart/form-data")) {
    const form = await request.formData();
    body = JSON.parse(String(form.get("payload_json")));
    files = [form.get("files[0]")].filter((each) => each instanceof File);
  } else if (type === "application/json") {
    const text = await request.text();
    // Discord takes the header at its word.
    if (!text)
      return refuse(400, 50109, "The request body contains invalid JSON.");
    body = JSON.parse(text);
  }
  const [what, ...path] = pathname.replace("/api/v10/", "").split("/");
  if (what === "applications") {
    const flags = bot === FAKE_BLIND_BOT_TOKEN ? 0 : 1 << 19;
    const id = bot === OTHER_BOT_TOKEN ? "7" : FAKE_DISCORD_APP.clientId;
    return Response.json({ id, name: "home-bot", flags });
  }
  if (what === "users") return Response.json(BOT);
  if (method !== "GET") {
    const isText = path.length === 2 && path[1] === "messages";
    if (bot === FAKE_OLD_BOT_TOKEN && (!isText || files.length > 0)) {
      return refuse(403, 50013, "Missing Permissions");
    }
    changes.push({ method, path: path.join("/"), body });
  }
  return what === "guilds"
    ? answerGuild(request, path, body)
    : answerChannel(request, path, body, files);
}

globalThis.fetch = Object.assign(fakeFetch, realFetch);

/** For tests in the same process: a channel's latest message and who it notified. */
export const lastMessage = (channelId: string = GENERAL) =>
  messagesIn(channelId).at(-1);
/** In all channels together. */
export const countMessages = () => [...messages.values()].flat().length;
