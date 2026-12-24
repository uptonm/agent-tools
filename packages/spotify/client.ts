import { requestJson, type Tokens, ToolError } from "@agent-tools/internal";
import { z } from "zod";

const API = "https://api.spotify.com/v1";
const TOKEN_URL = "https://accounts.spotify.com/api/token";
/** From https://accounts.spotify.com/.well-known/oauth-authorization-server */
const REVOKE_URL = "https://accounts.spotify.com/oauth2/revoke/v1";

const refusalSchema = z.object({
  error: z.object({ message: z.string(), reason: z.string().optional() }),
});

const tokenRefusalSchema = z.object({ error: z.string() });

const tokensSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string().optional(),
  expires_in: z.number(),
});

export interface AppCredential {
  readonly clientId: string;
  readonly clientSecret: string;
}

type Query = Record<string, string | number | undefined>;

export interface SpotifyClient {
  get<Data extends z.ZodType>(
    path: string,
    query: Query,
    response: Data,
  ): Promise<z.output<Data>>;
}

const signInEnded = () =>
  new ToolError(
    "unauthorized",
    "The sign-in at Spotify has ended. Connect it again on the Connectors page.",
  );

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
      return signInEnded();
    case 403:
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

/** Reads from Spotify, as whoever the token belongs to. */
export function createSpotifyClient(token: string): SpotifyClient {
  return {
    get(path, query, response) {
      const url = new URL(`${API}${path}`);
      for (const [name, value] of Object.entries(query)) {
        if (value !== undefined) url.searchParams.set(name, String(value));
      }
      return requestJson({
        url: url.href,
        headers: { authorization: `Bearer ${token}` },
        response,
        effect: "read",
        explain,
      });
    },
  };
}

function explainSignIn(body: unknown): ToolError | undefined {
  const refusal = tokenRefusalSchema.safeParse(body);
  switch (refusal.data?.error) {
    case "invalid_client":
      return new ToolError(
        "unauthorized",
        "Spotify rejected the app's client ID or client secret.",
      );
    case "invalid_grant":
      return signInEnded();
    default:
      return undefined;
  }
}

/** Talks to Spotify as the app, which signs users in. */
export function createSpotifyAppClient({
  clientId,
  clientSecret,
}: AppCredential) {
  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const ask = <Data extends z.ZodType>(
    url: string,
    form: Record<string, string>,
    response: Data,
  ) =>
    requestJson({
      url,
      headers: { authorization: `Basic ${basic}` },
      body: new URLSearchParams(form),
      response,
      // Can be sent again: if the first try did work, its answer is lost anyway.
      effect: "read",
      explain: explainSignIn,
    });

  async function askTokens(form: Record<string, string>): Promise<Tokens> {
    const tokens = await ask(TOKEN_URL, form, tokensSchema);
    return {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresIn: tokens.expires_in,
    };
  }

  return {
    /** Fails for a wrong ID or secret. The token only sees the public catalog. */
    async signInAsApp(): Promise<string> {
      const form = { grant_type: "client_credentials" };
      return (await askTokens(form)).accessToken;
    },

    exchange: (code: string, redirectUri: string) =>
      askTokens({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
      }),

    refresh: (refreshToken: string) =>
      askTokens({ grant_type: "refresh_token", refresh_token: refreshToken }),

    /** Spotify also accepts a token that already ended: RFC 7009. */
    async revoke(token: string): Promise<void> {
      await ask(REVOKE_URL, { token }, z.unknown());
    },
  };
}
