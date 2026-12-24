/**
 * Stands in for Discord: importing this answers discord.com from memory.
 * Its refusals are the ones in Discord's docs.
 */
export const FAKE_BOT_TOKEN = "fake-bot-token";
export const FAKE_GUILD = "100000000000000001";
export const GENERAL = "200000000000000001";
/** The bot can see this channel, but not use it. */
export const PRIVATE = "200000000000000002";

const channels = [
  { id: GENERAL, type: 0, name: "general", topic: "Anything" },
  { id: PRIVATE, type: 0, name: "private" },
  { id: "200000000000000003", type: 2, name: "Voice" },
  { id: "200000000000000004", type: 4, name: "A category" },
];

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
const messages: Message[] = [];

function add(username: string, content: string, notified: string[] = []) {
  const message = {
    id: String(++lastId),
    channel_id: GENERAL,
    author: { id: "400000000000000001", username },
    content,
    timestamp: `2026-06-30T00:00:0${messages.length % 10}.000000+00:00`,
    notified,
  };
  messages.push(message);
  return message;
}
add("ada", "First");
add("sam", "Second");
add("ada", "Third");

/** Discord notifies all of these unless `allowed_mentions` leaves them out. */
const MENTIONS = {
  everyone: /@(everyone|here)/,
  roles: /<@&\d+>/,
  users: /<@\d+>/,
};

function send(body: {
  content?: string;
  allowed_mentions?: { parse: string[] };
}) {
  const { content = "", allowed_mentions } = body;
  const allowed = allowed_mentions?.parse ?? Object.keys(MENTIONS);
  const notified = Object.entries(MENTIONS)
    .filter(([kind, form]) => allowed.includes(kind) && form.test(content))
    .map(([kind]) => kind);
  return add("bot", content, notified);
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
  if (request.headers.get("authorization") !== `Bot ${FAKE_BOT_TOKEN}`) {
    return refuse(401, 0, "401: Unauthorized");
  }
  const [what, id, list] = pathname.replace("/api/v10/", "").split("/");
  if (what === "users") return Response.json({ id: "1", username: "home-bot" });
  if (what === "guilds") {
    if (id !== FAKE_GUILD) return refuse(404, 10004, "Unknown Guild");
    if (list) return Response.json(channels);
    return Response.json({ id, name: "Home", owner_id: "1" });
  }
  if (id === PRIVATE) return refuse(403, 50001, "Missing Access");
  if (id !== GENERAL) return refuse(404, 10003, "Unknown Channel");
  if (request.method === "POST") {
    const { notified: _, ...sent } = send(await request.json());
    return Response.json(sent);
  }
  const newestFirst = messages.toReversed();
  return Response.json(
    newestFirst.slice(0, Number(searchParams.get("limit") ?? 50)),
  );
}

globalThis.fetch = Object.assign(fakeFetch, realFetch);

/** For tests in the same process: the latest message and who it notified. */
export const lastMessage = () => messages.at(-1);
export const countMessages = () => messages.length;
