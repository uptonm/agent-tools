import type { OAuthSignIn, Values } from "@agent-tools/internal";
import { checkApp, type LinearApp, requestTokens, revokeToken } from "./client";

function appOf({ clientId, clientSecret }: Values): LinearApp {
  if (!clientId || !clientSecret) {
    throw new Error("The Linear app isn't complete.");
  }
  return { clientId, clientSecret };
}

export const connection: OAuthSignIn = {
  kind: "oauth",
  oldFields: ["apiKey"],

  app: {
    fields: ["clientId", "clientSecret"],
    forTools: [],
    check: (app) => checkApp(appOf(app)),
  },

  signInPage: ({ app, redirectUri }, { state, challenge }) =>
    `https://linear.app/oauth/authorize?${new URLSearchParams({
      client_id: appOf(app).clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      // Changing a project needs all of `write`. The narrower ones only cover issues and comments.
      scope: "read,write",
      // What the tools do shows up as done by the user.
      actor: "user",
      // Always asks, so the user can pick another workspace.
      prompt: "consent",
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
    })}`,

  exchange: ({ app, redirectUri }, { code, verifier }) =>
    requestTokens(appOf(app), {
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
    }),

  refresh: ({ app }, refreshToken) =>
    requestTokens(appOf(app), {
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),

  /** Linear's docs don't say that ending one of the two ends the other. */
  async revoke(_client, { accessToken, refreshToken }) {
    if (refreshToken) await revokeToken(refreshToken);
    await revokeToken(accessToken);
  },
};
