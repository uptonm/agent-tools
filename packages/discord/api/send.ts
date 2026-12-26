import { readFields, ToolError } from "@agent-tools/internal";
import type { ApiConnector } from "@agent-tools/internal/api";
import { z } from "zod";
import { appFields } from "../connect";

const API = "https://discord.com/api/v10";

const connectionFields = {
  guildId: {
    label: "server",
    kind: "setting",
    required: true,
    help: "Press Connect.",
  },
} as const;

const channelSchema = z.object({
  guild_id: z.string().optional(),
});

const missing = () =>
  new ToolError(
    "not_found",
    "The connected Discord server has no such channel, or the bot can't see it.",
  );

async function discordGet(path: string, botToken: string) {
  const response = await fetch(`${API}${path}`, {
    headers: { authorization: `Bot ${botToken}` },
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  return response;
}

/** Same rule as check-channel.ts: the bot is in other people's servers too. */
async function checkChannel(
  channelId: string,
  guildId: string,
  botToken: string,
) {
  const response = await discordGet(`/channels/${channelId}`, botToken);
  if (response.status === 404 || response.status === 403) {
    await response.body?.cancel();
    throw missing();
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new ToolError("upstream", "Discord did not answer.");
  }
  const parsed = channelSchema.safeParse(await response.json());
  if (!parsed.success || parsed.data.guild_id !== guildId) throw missing();
}

function idsIn(path: string) {
  const parts = path.split("/").filter(Boolean);
  const guilds: string[] = [];
  const channels: string[] = [];
  for (let i = 0; i < parts.length - 1; i++) {
    const here = parts[i];
    const next = parts[i + 1];
    if (!here || !next || next.startsWith("@")) continue;
    if (here === "guilds" && next !== "templates") guilds.push(next);
    if (here === "channels" || here === "stage-instances") channels.push(next);
  }
  return { guilds, channels };
}

function valuesNamed(
  request: { query: URLSearchParams; body?: string },
  names: readonly string[],
) {
  const found: string[] = [];
  for (const name of names) {
    const fromQuery = request.query.get(name);
    if (fromQuery) found.push(fromQuery);
  }
  if (request.body) {
    try {
      const body = JSON.parse(request.body) as Record<string, unknown>;
      for (const name of names) {
        const value = body[name];
        if (typeof value === "string" && value) found.push(value);
      }
    } catch {
      /* The runner already encoded JSON. A non-object body has no IDs. */
    }
  }
  return found;
}

export const send: ApiConnector["send"] = async (request, context) => {
  if (!request.path.startsWith("/") || request.path.startsWith("//")) {
    throw new ToolError("invalid_input", "Invalid Discord API path.");
  }
  const { botToken, guildId } = await readFields(
    "discord",
    { botToken: appFields.botToken, ...connectionFields },
    context,
  );
  const inPath = idsIn(request.path);
  const guilds = [
    ...inPath.guilds,
    ...valuesNamed(request, ["guild_id", "guildId"]),
  ];
  const channels = [
    ...inPath.channels,
    ...valuesNamed(request, ["channel_id", "channelId"]),
  ];
  for (const id of guilds) {
    if (id !== guildId) {
      throw new ToolError(
        "not_found",
        "The connected Discord server has no such channel, or the bot can't see it.",
      );
    }
  }
  for (const id of channels) await checkChannel(id, guildId, botToken);

  const address = new URL(`${API}${request.path}`);
  address.search = request.query.toString();
  const response = await fetch(address, {
    method: request.method,
    headers: {
      ...request.headers,
      authorization: `Bot ${botToken}`,
      ...(request.media &&
        request.body !== undefined && { "content-type": request.media }),
    },
    ...(request.body !== undefined && { body: request.body }),
    redirect: "manual",
    signal: AbortSignal.timeout(
      request.method === "GET" || request.method === "HEAD" ? 15_000 : 30_000,
    ),
  });
  return { response, secrets: [botToken] };
};
