import { AppRefused, requestJson, ToolError } from "@agent-tools/internal";
import { z } from "zod";

const API = "https://discord.com/api/v10";

export interface AppCredential {
  readonly clientId: string;
  readonly clientSecret: string;
}

const refusalSchema = z.object({ code: z.number(), message: z.string() });

const tokenRefusalSchema = z.object({ error: z.string() });

interface Change {
  /** A POST without one. */
  method?: "PUT" | "PATCH" | "DELETE";
  /** Sent as JSON, or as a form with a file in it. */
  body?: unknown;
  /** The permission it takes, as Discord's settings call it. */
  needs: string;
}

export interface DiscordClient {
  get<Data extends z.ZodType>(
    path: string,
    response: Data,
  ): Promise<z.output<Data>>;
  /** Sent once: Discord would post a second try as a second message. */
  change<Data extends z.ZodType>(
    path: string,
    change: Change,
    response: Data,
  ): Promise<z.output<Data>>;
}

/** What Discord says, with a 403, about a channel that exists but that the bot can't see. */
const MISSING_ACCESS = 50001;
/** And about something that the bot may not do there. */
const MISSING_PERMISSIONS = 50013;

/**
 * Discord also answers 403 to a good token, for something the bot may not do.
 * Its message names the problem and never repeats what was sent.
 */
function explain(
  body: unknown,
  status: number,
  needs?: string,
): ToolError | undefined {
  if (status === 401) {
    return new AppRefused("Discord rejected the bot token.");
  }
  const refusal = refusalSchema.safeParse(body);
  if (!refusal.success || status === 429) return undefined;
  const { code, message } = refusal.data;
  if (code === MISSING_PERMISSIONS && needs) {
    return new ToolError(
      "unauthorized",
      `The bot isn't allowed to do that. It needs the permission ${needs} there. Connect Discord again on the Connectors page to give it every permission, or change the bot's role or the channel's permissions in Discord.`,
    );
  }
  const says = `Discord: ${message} (${code}).`;
  if (status === 404 || code === MISSING_ACCESS) {
    return new ToolError("not_found", says);
  }
  return new ToolError(status === 400 ? "invalid_input" : "upstream", says);
}

/** Talks to Discord as the bot. */
export function createDiscordClient(botToken: string): DiscordClient {
  const headers = { authorization: `Bot ${botToken}` };
  return {
    get: (path, response) =>
      requestJson({
        url: `${API}${path}`,
        headers,
        response,
        effect: "read",
        explain,
      }),
    change: (path, { needs, ...request }, response) =>
      requestJson({
        url: `${API}${path}`,
        headers,
        ...request,
        response,
        effect: "write",
        explain: (body, status) => explain(body, status, needs),
      }),
  };
}

/** Talks to Discord as the app, which signs users in and adds its bot to their servers. */
export function createAppClient({ clientId, clientSecret }: AppCredential) {
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const askToken = <Data extends z.ZodType>(
    form: Record<string, string>,
    response: Data,
  ) =>
    requestJson({
      url: `${API}/oauth2/token`,
      headers: { authorization: `Basic ${basic}` },
      body: new URLSearchParams(form),
      response,
      // Can be sent again: if the first try did work, its answer is lost anyway.
      effect: "read",
      explain(body) {
        const refusal = tokenRefusalSchema.safeParse(body);
        const error = refusal.success ? refusal.data.error : undefined;
        if (error === "invalid_client") {
          return new AppRefused(
            "Discord rejected the app's client ID or client secret.",
          );
        }
        if (error === "invalid_grant") {
          return new ToolError(
            "unauthorized",
            "Discord didn't accept the sign-in. Press Connect again.",
          );
        }
        return undefined;
      },
    });

  return {
    /** Fails for a wrong ID or secret. The token that Discord then sends isn't used. */
    async check(): Promise<void> {
      const form = { grant_type: "client_credentials", scope: "identify" };
      await askToken(form, z.object({}));
    },

    /** The server that the user just added the bot to. The user's own token isn't kept. */
    async findGuild(
      code: string,
      redirectUri: string,
    ): Promise<string | undefined> {
      const { guild } = await askToken(
        { grant_type: "authorization_code", code, redirect_uri: redirectUri },
        z.object({ guild: z.object({ id: z.string() }).optional() }),
      );
      return guild?.id;
    },
  };
}
