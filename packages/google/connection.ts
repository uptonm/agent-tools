import {
  type OAuthSignIn,
  type Tokens,
  ToolError,
  type Values,
} from "@agent-tools/internal";
import { ALL_SCOPES, accessIn } from "./access";
import {
  checkApp,
  type GoogleApp,
  grantedScopes,
  requestTokens,
  revokeToken,
} from "./client";

/** How Google names itself, next to the code it sends. */
const ISSUER = "https://accounts.google.com";

function appOf({ clientId, clientSecret }: Values): GoogleApp {
  if (!clientId || !clientSecret) {
    throw new Error("The Google client isn't complete.");
  }
  return { clientId, clientSecret };
}

const toTokens = (
  answer: Awaited<ReturnType<typeof requestTokens>>,
): Tokens => ({
  accessToken: answer.access_token,
  refreshToken: answer.refresh_token,
  expiresIn: answer.expires_in,
});

export const connection: OAuthSignIn = {
  kind: "oauth",
  pageNote:
    "Google will say that it hasn't verified this app, because it's your own. Select Advanced, then Go to … (unsafe). Then tick every box. A box that you leave empty only turns off the tools that need it.",

  app: {
    fields: ["clientId", "clientSecret"],
    forTools: [],
    check: (app) => checkApp(appOf(app)),
  },

  signInPage: ({ app, redirectUri }, { state, challenge, additionalScopes }) =>
    `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
      client_id: appOf(app).clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: (additionalScopes ?? ALL_SCOPES).join(" "),
      ...(additionalScopes && { include_granted_scopes: "true" }),
      // Together these make Google send a refresh token every time.
      access_type: "offline",
      prompt: "consent",
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
    })}`,

  async exchange(
    { app, redirectUri },
    { code, issuer, verifier, existingScopes, requestedScope },
  ) {
    if (issuer !== undefined && issuer !== ISSUER) {
      throw new ToolError("unauthorized", "That code didn't come from Google.");
    }
    const answer = await requestTokens(appOf(app), {
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
    });
    // Not revoked: that would also end a sign-in that is saved already.
    if (accessIn(answer.scope ?? "").length === 0) {
      throw new ToolError(
        "unauthorized",
        "No box was ticked on Google's page, so nothing was connected.",
      );
    }
    if (!answer.refresh_token) {
      throw new ToolError("upstream", "Google sent no refresh token.");
    }
    if (existingScopes) {
      const previous = existingScopes.join(" ");
      const allowed = new Set([
        ...existingScopes,
        ...(requestedScope ?? "").split(" "),
      ]);
      const scope = await grantedScopes(answer.access_token);
      const access = accessIn(scope);
      const before = accessIn(previous);
      if (
        scope.split(/\s+/).some((each) => !allowed.has(each)) ||
        before.some((each) => !access.includes(each))
      ) {
        throw new ToolError(
          "unauthorized",
          "Google returned a different set of permissions. The existing connection is still in use.",
        );
      }
      if (!access.some((each) => !before.includes(each))) {
        throw new ToolError(
          "unauthorized",
          "Google granted no additional permissions. The existing connection is still in use.",
        );
      }
    }
    return toTokens(answer);
  },

  refresh: async ({ app }, refreshToken) =>
    toTokens(
      await requestTokens(appOf(app), {
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    ),

  /** Either token ends the whole sign-in. An access token may have run out already. */
  revoke: (_client, { accessToken, refreshToken }) =>
    revokeToken(refreshToken ?? accessToken),
};
