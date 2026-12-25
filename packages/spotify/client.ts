import {
  AppBlocked,
  requestJson,
  type Tokens,
  type ToolError,
} from "@agent-tools/internal";
import type { ApiReply, ApiRequest } from "@agent-tools/internal/api";
import { z } from "zod";
import { explain, Forbidden, signInEnded } from "./refusals";

const API = "https://api.spotify.com/v1";
const TOKEN_URL = "https://accounts.spotify.com/api/token";
/** From https://accounts.spotify.com/.well-known/oauth-authorization-server */
const REVOKE_URL = "https://accounts.spotify.com/oauth2/revoke/v1";

/** A finished request from the hosted API runner. Never follows a redirect. */
export async function sendApiRequest(
  request: ApiRequest,
  token: string,
): Promise<ApiReply> {
  const address = new URL(`${API}${request.path}`);
  address.search = request.query.toString();
  const response = await fetch(address, {
    method: request.method,
    headers: {
      authorization: `Bearer ${token}`,
      ...request.headers,
      ...(request.media &&
        request.body !== undefined && { "content-type": request.media }),
    },
    ...(request.body !== undefined && { body: request.body }),
    redirect: "manual",
    signal: AbortSignal.timeout(
      request.method === "GET" || request.method === "HEAD" ? 15_000 : 30_000,
    ),
  });
  return { response, secrets: [token] };
}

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

interface Change {
  query?: Query;
  /** Left out for what Spotify wants in the address alone. */
  body?: Record<string, unknown>;
}

export interface SpotifyClient {
  get<Data extends z.ZodType>(
    path: string,
    query: Query,
    response: Data,
  ): Promise<z.output<Data>>;
  /** Changes something, once. Without `response`, whatever Spotify answers is fine. */
  change<Data extends z.ZodType = z.ZodUnknown>(
    method: "POST" | "PUT" | "DELETE",
    path: string,
    change?: Change,
    response?: Data,
  ): Promise<z.output<Data>>;
}

/** Talks to Spotify as whoever the token belongs to. */
export function createSpotifyClient(token: string): SpotifyClient {
  const headers = { authorization: `Bearer ${token}` };

  function addressOf(path: string, query: Query = {}): string {
    const url = new URL(`${API}${path}`);
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(name, String(value));
    }
    return url.href;
  }

  const look = <Data extends z.ZodType>(
    path: string,
    query: Query,
    response: Data,
  ) =>
    requestJson({
      url: addressOf(path, query),
      headers,
      response,
      effect: "read",
      explain,
    });

  /**
   * Whether Spotify still lets this app in at all. A search needs no
   * permission, so when that is forbidden too, everything is.
   */
  async function isLetIn(): Promise<boolean> {
    try {
      await look("/search", { q: "a", type: "track", limit: 1 }, z.unknown());
    } catch (error) {
      return !(error instanceof Forbidden);
    }
    return true;
  }

  /** Tells a no to one thing from a no to everything. */
  async function orBlocked<Answer>(running: Promise<Answer>): Promise<Answer> {
    try {
      return await running;
    } catch (error) {
      if (!(error instanceof Forbidden) || (await isLetIn())) throw error;
      throw new AppBlocked(
        "Spotify doesn't let this app in any more. Either it blocked the app, because its policy forbids AI agents, or the app's owner has no Premium. https://developer.spotify.com/dashboard shows which. Everything else in Agent Tools goes on working.",
      );
    }
  }

  return {
    get: (path, query, response) => orBlocked(look(path, query, response)),

    change<Data extends z.ZodType = z.ZodUnknown>(
      method: "POST" | "PUT" | "DELETE",
      path: string,
      { query, body }: Change = {},
      response?: Data,
    ) {
      const isPost = method === "POST";
      return orBlocked(
        requestJson({
          url: addressOf(path, query),
          headers,
          // Without a method, it's a POST as soon as there's a body.
          ...(!isPost && { method }),
          body: body ?? (isPost ? {} : undefined),
          response: (response ?? z.unknown()) as Data,
          effect: "write",
          explain,
        }),
      );
    },
  };
}

function explainSignIn(body: unknown): ToolError | undefined {
  const refusal = tokenRefusalSchema.safeParse(body);
  switch (refusal.data?.error) {
    case "invalid_client":
      return new AppBlocked(
        "Spotify doesn't accept this app. Either it blocked the app, because its policy forbids AI agents, or the client ID or client secret is wrong. Everything else in Agent Tools goes on working.",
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
