import { createHash, randomBytes } from "node:crypto";

/**
 * Home Assistant's own sign-in, as its source has it in 2026.12:
 * homeassistant/components/auth. It needs no login, and knows its clients by
 * the address of their website.
 */

/** Every token here starts with one of these, so a test can look for any that leaked. */
export const ACCESS = "fake-assistant-access-";
export const REFRESH = "fake-assistant-refresh-";

interface Code {
  clientId: string;
  challenge: string | null;
}

export function createSignIn() {
  const codes = new Map<string, Code>();
  /** The client that each refresh token was given to. */
  const refreshTokens = new Map<string, string>();
  /** The refresh token that each access token came from. */
  const accessTokens = new Map<string, string>();
  const state = {
    /** Before some time in 2026, it ignored PKCE. */
    knowsPkce: true,
    isStarting: false,
    /** False for a user who was turned off, or may only sign in at home. */
    isUserAllowed: true,
    expiresIn: 1800,
    delayMs: 0,
    /** What the manifest says. Another device has another name, or none. */
    name: "Home Assistant",
  };
  const asked = { exchange: 0, refresh: 0, revoke: 0 };
  const random = () => randomBytes(12).toString("hex");
  const refuse = (error: string, status = 400) =>
    Response.json({ error }, { status });

  function giveAccess(refreshToken: string) {
    const access_token = ACCESS + random();
    accessTokens.set(access_token, refreshToken);
    return { access_token, token_type: "Bearer", expires_in: state.expiresIn };
  }

  function exchange(form: Record<string, string>): Response {
    asked.exchange += 1;
    const code = codes.get(form.code ?? "");
    codes.delete(form.code ?? "");
    if (!code || code.clientId !== form.client_id) {
      return refuse("invalid_request");
    }
    if (state.knowsPkce) {
      const challenge = createHash("sha256")
        .update(form.code_verifier ?? "")
        .digest("base64url");
      if (code.challenge === null && form.code_verifier) {
        return refuse("invalid_request");
      }
      if (code.challenge !== null && code.challenge !== challenge) {
        return refuse("invalid_grant");
      }
    }
    if (!state.isUserAllowed) return refuse("access_denied", 403);
    const refresh_token = REFRESH + random();
    refreshTokens.set(refresh_token, code.clientId);
    return Response.json({ ...giveAccess(refresh_token), refresh_token });
  }

  function refresh(form: Record<string, string>): Response {
    asked.refresh += 1;
    const token = form.refresh_token ?? "";
    const clientId = refreshTokens.get(token);
    if (clientId === undefined) return refuse("invalid_grant");
    if (clientId !== form.client_id) return refuse("invalid_request");
    if (!state.isUserAllowed) return refuse("access_denied", 403);
    // It leaves out the refresh token, which stays the same.
    return Response.json(giveAccess(token));
  }

  function revoke(form: Record<string, string>): Response {
    asked.revoke += 1;
    const ended = form.token ?? "";
    refreshTokens.delete(ended);
    for (const [access, from] of accessTokens) {
      if (from === ended) accessTokens.delete(access);
    }
    return new Response();
  }

  return {
    state,
    asked,
    refreshTokens,
    isValid: (token: string) => accessTokens.has(token),
    /** What needs no login. Undefined for any other address. */
    async answer(request: Request): Promise<Response | undefined> {
      const { pathname } = new URL(request.url);
      const route = `${request.method} ${pathname}`;
      if (state.isStarting) return new Response("Starting", { status: 503 });
      if (route === "GET /manifest.json") {
        return Response.json({ name: state.name });
      }
      if (route !== "POST /auth/token" && route !== "POST /auth/revoke") return;
      const form = Object.fromEntries(
        new URLSearchParams(await request.text()),
      );
      await Bun.sleep(state.delayMs);
      if (route === "POST /auth/revoke") return revoke(form);
      if (form.grant_type === "refresh_token") return refresh(form);
      if (form.grant_type === "authorization_code") return exchange(form);
      return refuse("unsupported_grant_type");
    },
    /** The user signs in on the page and is sent back to the address this returns. */
    approve(page: URL): URL {
      const ask = page.searchParams;
      const clientId = ask.get("client_id") ?? "";
      const back = new URL(ask.get("redirect_uri") ?? "");
      if (page.pathname !== "/auth/authorize") throw new Error("Not the page.");
      if (new URL(clientId).origin !== back.origin) {
        throw new Error("Invalid client id or redirect uri.");
      }
      const code = random();
      const challenge = ask.get("code_challenge");
      if (challenge && ask.get("code_challenge_method") !== "S256") {
        throw new Error("Only S256.");
      }
      codes.set(code, { clientId, challenge });
      back.searchParams.set("code", code);
      back.searchParams.set("state", ask.get("state") ?? "");
      return back;
    },
  };
}
