import type { AppAddresses, OAuthSignIn, Values } from "@agent-tools/internal";
import { checkApp, type LinearApp, requestTokens, revokeToken } from "./client";
import { appFields } from "./connect";

function appOf({ clientId, clientSecret }: Values): LinearApp {
  if (!clientId || !clientSecret) {
    throw new Error("The Linear app isn't complete.");
  }
  return { clientId, clientSecret };
}

/** Linear's form for a new app, filled in: https://linear.app/developers/oauth-app-manifests */
function createPage({ home, connected }: AppAddresses): string {
  const manifest = {
    schemaVersion: "1.0.0",
    // Only for the workspace it's made in.
    distribution: "private",
    display: { description: "Lets my agents and scripts use Linear as me." },
    developer: { name: "agent-tools" },
    oauth: {
      client_name: "agent-tools",
      client_uri: home,
      redirect_uris: [connected],
      grant_types: ["authorization_code"],
    },
  };
  const query = new URLSearchParams({ manifest: JSON.stringify(manifest) });
  return `https://linear.app/settings/api/applications/new?${query}`;
}

export const connection: OAuthSignIn = {
  kind: "oauth",
  oldFields: ["apiKey"],

  app: {
    fields: appFields,
    forTools: [],
    steps: (addresses) => [
      {
        text: "As an admin of the workspace, open Linear's form for a new app. It's filled in already. Check that its callback URL is the one below, then create the app.",
        link: createPage(addresses),
        copy: addresses.connected,
        // Linear may show the new app's secret right away.
        hasSecret: true,
      },
      {
        text: "Copy the client ID and client secret from the app's page in Linear, and enter both here.",
        hasSecret: true,
      },
    ],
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
