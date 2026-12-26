import {
  type Answer,
  AppRefused,
  type OAuthClient,
  type Tokens,
  ToolError,
  type Values,
} from "@agent-tools/internal";
import { z } from "zod";
import type { Scopes } from "./scopes";

/** The only file that talks to Cloudflare's sign-in. client.ts talks to its API. */

const ISSUER = "https://dash.cloudflare.com";
const TIMEOUT_MS = 20_000;
/** Asks for a refresh token too. */
const KEEP = "offline_access";

const tokensSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  // Cloudflare's docs don't say how long a token lasts. Only this does.
  expires_in: z.number().positive().optional(),
  scope: z.string().optional(),
});
const refusalSchema = z.object({ error: z.string() });

/** Where people end a sign-in by hand. */
const END_BY_HAND =
  "https://dash.cloudflare.com/profile/access-management/authorization";
const UNEXPECTED = "Cloudflare's sign-in sent an unexpected response.";

const WRONG_CLIENT =
  "Cloudflare refused this server's client ID or client secret. Check both, and that the client's token authentication method is Client Secret Basic.";

/** RFC 6749 wants both parts encoded as in a form first. */
function basicAuth({ clientId = "", clientSecret = "" }: Values): string {
  const [id, secret] = [clientId, clientSecret].map((part) =>
    new URLSearchParams({ part }).toString().slice("part=".length),
  );
  return `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`;
}

/** Returns Cloudflare's answer, or the word for why it refused. A wrong client always throws. */
async function ask(
  app: Values,
  path: "token" | "revoke",
  form: Record<string, string>,
): Promise<{ body: unknown } | { refusal: string }> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let response: Response;
  let body: unknown;
  try {
    // Never tried again: codes and refresh tokens may work only once.
    response = await fetch(`${ISSUER}/oauth2/${path}`, {
      method: "POST",
      headers: { authorization: basicAuth(app) },
      body: new URLSearchParams(form),
      signal,
    });
    body = await response.json().catch(() => undefined);
    signal.throwIfAborted();
  } catch (cause) {
    const message = signal.aborted
      ? "Cloudflare's sign-in timed out."
      : "Cloudflare did not answer.";
    throw new ToolError("upstream", message, { cause });
  }
  const { ok, status } = response;
  if (ok) return { body };
  const { data } = refusalSchema.safeParse(body);
  if (data?.error === "invalid_client") {
    throw new AppRefused(WRONG_CLIENT);
  }
  if (status === 429) {
    throw new ToolError(
      "rate_limited",
      "Cloudflare's sign-in is limiting requests. Wait before trying again.",
    );
  }
  if (data && status >= 400 && status < 500) return { refusal: data.error };
  throw new ToolError("upstream", `Cloudflare's sign-in returned ${status}.`);
}

/** Undefined when there's no token in it. */
function readTokens(body: unknown) {
  const { data } = tokensSchema.safeParse(body);
  if (!data) return undefined;
  const { access_token, refresh_token, expires_in, scope } = data;
  const tokens = {
    accessToken: access_token,
    refreshToken: refresh_token,
    expiresIn: expires_in,
    grantedScopes: scope,
  } satisfies Tokens;
  return { tokens, scope };
}

/** Cloudflare's page where the user approves. `isKept` is for a sign-in that has to outlast its first token. */
export function signInPage(
  { app, redirectUri }: OAuthClient,
  { state, challenge }: { state: string; challenge: string },
  { scopes, isKept }: { scopes: Scopes; isKept: boolean },
): string {
  const query = new URLSearchParams({
    response_type: "code",
    client_id: app.clientId ?? "",
    redirect_uri: redirectUri,
    scope: [...Object.keys(scopes), ...(isKept ? [KEEP] : [])].join(" "),
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  return `${ISSUER}/oauth2/auth?${query}`;
}

/**
 * Swaps the one-time code for tokens. Cloudflare lets people leave out
 * permissions: `problem` is there when some of `scopes` are missing. The
 * sign-in is there all the same, so whoever gets it has to `end` it.
 *
 * Throws `upstream` when Cloudflare didn't say whether there's a sign-in now,
 * and anything else when there's none.
 */
export async function exchange(
  { app, redirectUri }: OAuthClient,
  {
    code,
    issuer,
    verifier,
  }: Pick<Answer, "issuer" | "verifier"> & {
    code: string;
  },
  scopes: Scopes,
): Promise<{ tokens: Tokens; problem: ToolError | undefined }> {
  if (issuer !== undefined && issuer !== ISSUER) {
    throw new ToolError(
      "unauthorized",
      "This sign-in didn't come from Cloudflare. Start it again.",
    );
  }
  const unclear = (message: string, cause?: unknown) =>
    new ToolError(
      "upstream",
      `${message} The sign-in may be active all the same. To end it, open ${END_BY_HAND}. Press Connect again to retry.`,
      { cause },
    );
  const answer = await ask(app, "token", {
    grant_type: "authorization_code",
    code,
    code_verifier: verifier,
    redirect_uri: redirectUri,
  }).catch((error) => {
    const isUnclear = error instanceof ToolError && error.code === "upstream";
    throw isUnclear ? unclear(error.message, error) : error;
  });
  if ("refusal" in answer) {
    throw new ToolError(
      "unauthorized",
      "Cloudflare didn't accept the sign-in. Start it again.",
    );
  }
  const given = readTokens(answer.body);
  if (!given) throw unclear(UNEXPECTED);
  const { tokens, scope } = given;
  // Without a `scope`, it's what was asked for: RFC 6749, section 5.1.
  const granted = scope?.split(" ") ?? Object.keys(scopes);
  const missing = Object.keys(scopes).filter((id) => !granted.includes(id));
  if (missing.length === 0) return { tokens, problem: undefined };
  const names = missing.map((id) => scopes[id]).join(", ");
  const problem = new ToolError(
    "unauthorized",
    `Cloudflare left out permissions that are needed: ${names}. Start again and allow all of them.`,
  );
  return { tokens, problem };
}

export async function refresh(
  { app }: OAuthClient,
  refreshToken: string,
): Promise<Tokens> {
  const answer = await ask(app, "token", {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  if ("refusal" in answer) {
    // Only this word means that connecting again would help.
    if (answer.refusal !== "invalid_grant") {
      throw new ToolError(
        "upstream",
        "Cloudflare didn't renew the sign-in. Try again later.",
      );
    }
    throw new ToolError(
      "unauthorized",
      "The sign-in at Cloudflare has ended. Connect it again on the Connectors page.",
    );
  }
  const { tokens } = readTokens(answer.body) ?? {};
  // Without its end, nobody would know when to refresh it.
  if (tokens?.expiresIn !== undefined) return tokens;
  throw new ToolError("upstream", UNEXPECTED);
}

/** Ends a sign-in. Cloudflare says yes to a token that has already ended. */
export async function revoke(
  app: Values,
  { accessToken, refreshToken }: Pick<Tokens, "accessToken" | "refreshToken">,
): Promise<void> {
  // The refresh token first: it's the one that lasts.
  for (const token of [refreshToken, accessToken]) {
    if (!token) continue;
    const answer = await ask(app, "revoke", { token });
    if ("refusal" in answer) {
      throw new ToolError(
        "upstream",
        `Cloudflare didn't end the sign-in. Try again, or end it at ${END_BY_HAND}.`,
      );
    }
  }
}

/**
 * Ends a sign-in that nobody keeps, with a second try. Returns
 * what to tell the user when Cloudflare didn't confirm it.
 */
export async function end(
  app: Values,
  tokens: Tokens,
): Promise<string | undefined> {
  for (let left = 2; left > 0; left--) {
    try {
      await revoke(app, tokens);
      return undefined;
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
    }
  }
  const until =
    tokens.expiresIn === undefined
      ? ""
      : ` It runs out by itself at ${new Date(Date.now() + tokens.expiresIn * 1000).toISOString()}.`;
  return `Cloudflare didn't confirm that the sign-in ended.${until} To end it now, open ${END_BY_HAND}.`;
}

/**
 * Cloudflare has no call that only checks a client. Refreshing with a made-up
 * token does: it's refused either way, but for another reason when the client
 * itself is wrong. Nothing is changed.
 */
export async function checkClient(app: Values): Promise<void> {
  const answer = await ask(app, "token", {
    grant_type: "refresh_token",
    refresh_token: "not-a-token",
  });
  const refusal = "refusal" in answer ? answer.refusal : undefined;
  if (refusal === "unauthorized_client") {
    throw new AppRefused(
      "This client can't stay signed in. Add the grant type Refresh Token to it on Cloudflare.",
    );
  }
  if (refusal !== "invalid_grant") {
    throw new ToolError("upstream", "Cloudflare sent an unexpected answer.");
  }
}
