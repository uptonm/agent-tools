import { requestJson, ToolError } from "@agent-tools/internal";
import { z } from "zod";

const API = "https://discord.com/api/v10";

export interface AppCredential {
  readonly clientId: string;
  readonly clientSecret: string;
}

const refusalSchema = z.object({ code: z.number(), message: z.string() });

const tokenRefusalSchema = z.object({ error: z.string() });

export interface DiscordClient {
  get<Data extends z.ZodType>(
    path: string,
    response: Data,
  ): Promise<z.output<Data>>;
  /** Sent once: Discord would post a second try as a second message. */
  post<Data extends z.ZodType>(
    path: string,
    body: unknown,
    response: Data,
  ): Promise<z.output<Data>>;
}

/** What Discord says, with a 403, about a channel that exists but that the bot can't see. */
const MISSING_ACCESS = 50001;

/**
 * Discord also answers 403 to a good token, for something the bot may not do.
 * Its message names the problem and never repeats what was sent.
 */
function explain(body: unknown, status: number): ToolError | undefined {
  if (status === 401) {
    return new ToolError("unauthorized", "Discord rejected the bot token.");
  }
  const refusal = refusalSchema.safeParse(body);
  if (!refusal.success || status === 429) return undefined;
  const { code, message } = refusal.data;
  const isMissing = status === 404 || code === MISSING_ACCESS;
  return new ToolError(
    isMissing ? "not_found" : "upstream",
    `Discord: ${message} (${code}).`,
  );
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
    post: (path, body, response) =>
      requestJson({
        url: `${API}${path}`,
        headers,
        body,
        response,
        effect: "write",
        explain,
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
      explain(body, status) {
        const refusal = tokenRefusalSchema.safeParse(body);
        const error = refusal.success ? refusal.data.error : undefined;
        if (status === 401 || error === "invalid_client") {
          return new ToolError(
            "unauthorized",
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
