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

const missing = () =>
  new ToolError(
    "not_found",
    "The connected Discord server has no such channel, or the bot can't see it.",
  );

async function requireResource<T>(response: Response, schema: z.ZodType<T>) {
  if (response.status === 404 || response.status === 403) {
    await response.body?.cancel();
    throw missing();
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new ToolError("upstream", "Discord did not answer.");
  }
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) throw missing();
  return parsed.data;
}

const snowflake = z.string().regex(/^\d+$/);
const guildResource = z.object({ guild_id: snowflake });
const inviteResource = z.object({ guild: z.object({ id: snowflake }) });
const guildTemplate = z.object({ source_guild_id: snowflake });
const guildMember = z.object({ user: z.object({ id: snowflake }) });

function addIds(ids: Set<string>, value: unknown) {
  for (const id of Array.isArray(value) ? value : [value]) {
    if (id === null || id === undefined) continue;
    if (typeof id === "number" && !Number.isSafeInteger(id)) throw missing();
    const parsed = snowflake.safeParse(String(id));
    if (!parsed.success) throw missing();
    ids.add(parsed.data);
  }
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
  const lookup = (path: string) =>
    fetch(`${API}${path}`, {
      headers: { authorization: `Bot ${botToken}` },
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    });
  const sameGuild = (id: string) => {
    if (id !== guildId) throw missing();
  };
  const parts = request.path.split("/");
  const [, resource, id, ...rest] = parts;
  const guilds = new Set<string>();
  const channels = new Set<string>();
  const guildIndex = parts.indexOf("guilds");
  const guildInPath = parts[guildIndex + 1];
  if (guildIndex > 0 && guildInPath !== "templates")
    addIds(guilds, guildInPath);
  if (resource === "channels" || resource === "stage-instances") {
    addIds(channels, id);
  }

  const checkIds = (name: string, value: unknown) => {
    if (/(?:^|_)guild_ids?$/i.test(name)) addIds(guilds, value);
    if (
      name === "exempt_channels" ||
      /(?:^|_)(?:channel|thread|parent)_ids?$/i.test(name)
    ) {
      addIds(channels, value);
    }
  };
  for (const [name, value] of request.query) checkIds(name, value);
  const visitBody = (value: unknown) => {
    if (value && typeof value === "object") {
      for (const [key, entry] of Object.entries(value)) {
        checkIds(key, entry);
        visitBody(entry);
      }
    }
  };
  const body: unknown = request.body ? JSON.parse(request.body) : undefined;
  visitBody(body);
  if (request.path === "/users/@me/channels") {
    const input = z.strictObject({ recipient_id: snowflake }).safeParse(body);
    if (!input.success) throw missing();
    const recipient = input.data.recipient_id;
    const member = await requireResource(
      await lookup(`/guilds/${guildId}/members/${recipient}`),
      guildMember,
    );
    if (member.user.id !== recipient) throw missing();
  }
  if (request.path.endsWith("/permissions") && resource === "applications") {
    const input = z
      .object({
        permissions: z.array(z.object({ type: z.number(), id: snowflake })),
      })
      .safeParse(body);
    if (body !== undefined && !input.success) throw missing();
    for (const permission of input.data?.permissions ?? []) {
      if (
        permission.type === 3 &&
        permission.id !== String(BigInt(guildId) - 1n)
      )
        addIds(channels, permission.id);
    }
  }
  if (resource === "guilds" && rest[0] === "channels" && Array.isArray(body)) {
    for (const channel of body) addIds(channels, channel?.id);
  }
  for (const guild of guilds) sameGuild(guild);

  // Resolve resources whose server is not named in their path.
  if (resource === "invites" && id) {
    const invite = await requireResource(
      await lookup(`/invites/${id}`),
      inviteResource,
    );
    sameGuild(invite.guild.id);
  }
  if (resource === "webhooks" && id) {
    const webhook = await requireResource(
      await lookup(`/webhooks/${id}`),
      guildResource,
    );
    sameGuild(webhook.guild_id);
  }
  if (resource === "guilds" && id === "templates" && rest[0]) {
    const template = await requireResource(
      await lookup(request.path),
      guildTemplate,
    );
    sameGuild(template.source_guild_id);
  }
  for (const channel of channels) {
    const found = await requireResource(
      await lookup(`/channels/${channel}`),
      guildResource,
    );
    sameGuild(found.guild_id);
  }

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
