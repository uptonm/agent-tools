import { createHash, randomUUID } from "node:crypto";

/**
 * Linear's OAuth. Codes and tokens say what they are for, so a test can
 * approve in its own process while the hosted app runs in another. The
 * refusals are copied from what the real one sends for made-up values.
 */
export const LINEAR_APP = {
  clientId: "fake-linear-client",
  clientSecret: "fake-linear-secret",
};

const RECOVERY_MS = 30 * 60_000;

const seal = (value: object) =>
  Buffer.from(JSON.stringify({ ...value, nonce: randomUUID() })).toString(
    "base64url",
  );
function unseal(text = ""): Record<string, string> {
  try {
    return JSON.parse(Buffer.from(text, "base64url").toString());
  } catch {
    return {};
  }
}

/**
 * Approves on Linear's page, and returns where it sends the browser.
 * `isRemoved` is for a user who then removes the app in Linear's settings.
 */
export function approve(page: URL, { isRemoved = false } = {}): URL {
  const asked = Object.fromEntries(page.searchParams);
  const back = new URL(asked.redirect_uri ?? "");
  back.searchParams.set("code", seal({ ...asked, isRemoved }));
  back.searchParams.set("state", asked.state ?? "");
  return back;
}

const usedCodes = new Set<string>();
const revoked = new Set<string>();
/** When each refresh token was used. */
const spent = new Map<string, number>();

const refuse = (error: string, error_description: string) =>
  Response.json({ error, error_description }, { status: 400 });

/** `signIn` ties the tokens of one sign-in together. */
function give(signIn: string, scope: string, isRemoved: unknown) {
  const about = { signIn, scope, isRemoved };
  return Response.json({
    access_token: `lin_oauth_${seal(about)}`,
    refresh_token: `lin_refresh_${seal(about)}`,
    token_type: "Bearer",
    expires_in: 86_399,
    scope,
  });
}

const aboutToken = (token: string) =>
  unseal(token.replace(/^lin_(oauth|refresh)_/, ""));

function refresh(token: string): Response {
  const { signIn = "", scope = "", isRemoved } = aboutToken(token);
  const usedAt = spent.get(token) ?? Date.now();
  if (
    !token.startsWith("lin_refresh_") ||
    !signIn ||
    isRemoved ||
    revoked.has(signIn) ||
    Date.now() - usedAt > RECOVERY_MS
  ) {
    return refuse("invalid_grant", "Invalid refresh token");
  }
  spent.set(token, usedAt);
  return give(signIn, scope, isRemoved);
}

function exchange(form: Record<string, string>): Response {
  const { code = "", code_verifier = "", redirect_uri } = form;
  const asked = unseal(code);
  const challenge = createHash("sha256")
    .update(code_verifier)
    .digest("base64url");
  if (
    usedCodes.has(code) ||
    asked.client_id !== form.client_id ||
    asked.redirect_uri !== redirect_uri ||
    asked.code_challenge !== challenge ||
    asked.code_challenge_method !== "S256"
  ) {
    return refuse("invalid_grant", "Invalid authorization code");
  }
  usedCodes.add(code);
  const scope = (asked.scope ?? "").replaceAll(",", " ");
  return give(randomUUID(), scope, asked.isRemoved);
}

export async function answerSignIn(request: Request): Promise<Response> {
  const form = Object.fromEntries(new URLSearchParams(await request.text()));
  if (new URL(request.url).pathname === "/oauth/revoke") {
    const { signIn } = aboutToken(form.token ?? "");
    if (!signIn || revoked.has(signIn)) {
      return Response.json({ error: "Token not found" }, { status: 401 });
    }
    revoked.add(signIn);
    return new Response();
  }
  if (
    form.client_id !== LINEAR_APP.clientId ||
    form.client_secret !== LINEAR_APP.clientSecret
  ) {
    return refuse("invalid_client", "Invalid client: client is invalid");
  }
  return form.grant_type === "refresh_token"
    ? refresh(form.refresh_token ?? "")
    : exchange(form);
}

/** What the header may do. Undefined when Linear doesn't take it. */
export function scopesOf(authorization: string): string[] | undefined {
  const token = authorization.match(/^Bearer (lin_oauth_.+)$/)?.[1] ?? "";
  const { signIn, scope = "", isRemoved } = aboutToken(token);
  if (!signIn || isRemoved || revoked.has(signIn)) return undefined;
  return scope.split(" ");
}
