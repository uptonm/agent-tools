import { requestJson, ToolError } from "@agent-tools/internal";
import { z } from "zod";

const API = "https://discord.com/api/v10";

const refusalSchema = z.object({ code: z.number(), message: z.string() });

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

/**
 * Discord also answers 403 to a good token, for a channel the bot can't use.
 * Its message names the problem and never repeats what was sent.
 */
function explain(body: unknown, status: number): ToolError | undefined {
  const refusal = refusalSchema.safeParse(body);
  if (!refusal.success || status === 401 || status === 429) return undefined;
  const code = status === 404 ? "not_found" : "upstream";
  const { message } = refusal.data;
  return new ToolError(code, `Discord: ${message} (${refusal.data.code}).`);
}

/** The only file that talks to Discord. */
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
