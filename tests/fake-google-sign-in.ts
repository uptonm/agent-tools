import { createHash, randomUUID } from "node:crypto";

/**
 * Google's sign-in. Codes and tokens say what they are for, so a test can
 * approve in its own process while the hosted app runs in another.
 */
export const GOOGLE_CLIENT = {
  clientId: "fake.apps.googleusercontent.com",
  clientSecret: "fake-google-secret",
};

const SCOPE = "https://www.googleapis.com/auth/";
export const SCOPES = {
  gmail: `${SCOPE}gmail.modify`,
  gmailSettings: `${SCOPE}gmail.settings.basic`,
  calendar: `${SCOPE}calendar.readonly`,
  drive: `${SCOPE}drive`,
  calendarEvents: `${SCOPE}calendar.events`,
};
/** What everybody was asked for who connected before December 24, 2026. */
export const OLD_SCOPES = [
  SCOPES.gmail,
  SCOPES.gmailSettings,
  SCOPES.calendar,
  `${SCOPE}drive.readonly`,
];

const seal = (value: object) =>
  Buffer.from(JSON.stringify({ ...value, nonce: randomUUID() })).toString(
    "base64url",
  );
function unseal(text: unknown): Record<string, string> {
  try {
    return JSON.parse(Buffer.from(String(text), "base64url").toString());
  } catch {
    return {};
  }
}

/** Presses Allow on Google's page, with only some boxes ticked if given. */
export function approve(consentUrl: string, granted?: string[]): string {
  const asked = Object.fromEntries(new URL(consentUrl).searchParams);
  const back = new URL(asked.redirect_uri ?? "");
  const scope = granted?.join(" ") ?? asked.scope;
  back.searchParams.set("code", seal({ ...asked, scope }));
  back.searchParams.set("state", asked.state ?? "");
  back.searchParams.set("iss", "https://accounts.google.com");
  return back.href;
}

/** A refresh token, as if the user had signed in. */
export const signedIn = (scopes: string[] = Object.values(SCOPES)) =>
  `1//${seal({ scope: scopes.join(" ") })}`;

/** An access token, as the tools get it. */
export const accessTo = (scopes?: string[]) => accessFrom(signedIn(scopes));

const accessFrom = (refreshToken: string) =>
  `ya29.${seal({ scope: unseal(refreshToken.slice(3)).scope, refreshToken })}`;

const used = new Set<string>();
const revoked = new Set<string>();

const refuse = (error: string, status = 400) =>
  Response.json({ error, error_description: "Fake." }, { status });

function token(refreshToken: string, extra: object = {}) {
  const { scope } = unseal(refreshToken.slice(3));
  return Response.json({
    access_token: accessFrom(refreshToken),
    expires_in: 3599,
    scope,
    token_type: "Bearer",
    ...extra,
  });
}

export async function answerSignIn(request: Request): Promise<Response> {
  const form = Object.fromEntries(new URLSearchParams(await request.text()));
  const { pathname } = new URL(request.url);
  if (pathname === "/tokeninfo") {
    const scopes = scopesIn(form.access_token ?? "");
    return scopes
      ? Response.json({ scope: scopes.join(" "), expires_in: "3000" })
      : refuse("invalid_token");
  }
  if (pathname === "/revoke") {
    const given = form.token ?? "";
    if (!given.startsWith("1//") || revoked.has(given)) {
      return refuse("invalid_token");
    }
    revoked.add(given);
    return Response.json({});
  }
  const isClient =
    form.client_id === GOOGLE_CLIENT.clientId &&
    form.client_secret === GOOGLE_CLIENT.clientSecret;
  if (!isClient) return refuse("invalid_client", 401);

  if (form.grant_type === "refresh_token") {
    const given = form.refresh_token ?? "";
    const isGood = unseal(given.slice(3)).scope && !revoked.has(given);
    return isGood ? token(given) : refuse("invalid_grant");
  }
  const code = form.code ?? "";
  const asked = unseal(code);
  const challenge = createHash("sha256")
    .update(form.code_verifier ?? "")
    .digest("base64url");
  const isGood =
    !used.has(code) &&
    asked.client_id === form.client_id &&
    asked.redirect_uri === form.redirect_uri &&
    asked.code_challenge === challenge &&
    asked.code_challenge_method === "S256";
  if (!isGood) return refuse("invalid_grant");
  used.add(code);
  const refreshToken = signedIn((asked.scope ?? "").split(" "));
  // Google only sends one when asked in this way.
  const isLasting =
    asked.access_type === "offline" && asked.prompt === "consent";
  return token(refreshToken, isLasting ? { refresh_token: refreshToken } : {});
}

function scopesIn(accessToken: string): string[] | undefined {
  if (!accessToken.startsWith("ya29.")) return undefined;
  const { scope, refreshToken } = unseal(accessToken.slice("ya29.".length));
  if (!scope || revoked.has(refreshToken ?? "")) return undefined;
  return scope.split(" ");
}

/** The scopes of a request's access token, or undefined when it's no good. */
export const scopesOf = (request: Request) =>
  scopesIn(
    (request.headers.get("authorization") ?? "").replace(/^Bearer /, ""),
  );
