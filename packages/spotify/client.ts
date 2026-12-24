import { requestJson, ToolError } from "@agent-tools/internal";
import { z } from "zod";

const API = "https://api.spotify.com/v1";
const TOKEN_URL = "https://accounts.spotify.com/api/token";

const refusalSchema = z.object({
  error: z.object({ message: z.string(), reason: z.string().optional() }),
});

type Query = Record<string, string | number | undefined>;

export interface SpotifyClient {
  get<Data extends z.ZodType>(
    path: string,
    query: Query,
    response: Data,
  ): Promise<z.output<Data>>;
}

/** Signs in as the app itself, so it only sees the public catalog. */
async function signIn(clientId: string, clientSecret: string) {
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const { access_token } = await requestJson({
    url: TOKEN_URL,
    headers: { authorization: `Basic ${basic}` },
    body: new URLSearchParams({ grant_type: "client_credentials" }),
    response: z.object({ access_token: z.string() }),
    effect: "read",
    explain: (_body, status) =>
      status === 400
        ? new ToolError(
            "unauthorized",
            "Spotify rejected the client ID or secret.",
          )
        : undefined,
  });
  return access_token;
}

function explain(body: unknown, status: number): ToolError | undefined {
  const refusal = refusalSchema.safeParse(body);
  if (!refusal.success) return undefined;
  const { message, reason } = refusal.data.error;
  if (reason === "QUOTA_EXCEEDED") {
    return new ToolError(
      "rate_limited",
      "The Spotify account's quota is used up. Trying again soon won't help.",
    );
  }
  switch (status) {
    case 400:
      return new ToolError("invalid_input", `Spotify: ${message}`);
    case 401:
    case 403:
      // The token is seconds old, so it's this request that isn't allowed.
      return new ToolError("unauthorized", `Spotify: ${message}`);
    case 404:
      return new ToolError(
        "not_found",
        "Spotify has no such item, or doesn't show it to apps.",
      );
    default:
      return undefined;
  }
}

/** The only file that talks to Spotify. Make one client for each tool call. */
export function createSpotifyClient(
  clientId: string,
  clientSecret: string,
): SpotifyClient {
  let token: Promise<string> | undefined;
  return {
    async get(path, query, response) {
      token ??= signIn(clientId, clientSecret);
      const url = new URL(`${API}${path}`);
      for (const [name, value] of Object.entries(query)) {
        if (value !== undefined) url.searchParams.set(name, String(value));
      }
      return requestJson({
        url: url.href,
        headers: { authorization: `Bearer ${await token}` },
        response,
        effect: "read",
        explain,
      });
    },
  };
}
