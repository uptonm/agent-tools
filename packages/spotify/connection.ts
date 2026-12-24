import {
  type OAuthClient,
  type OAuthSignIn,
  ToolError,
  type Values,
} from "@agent-tools/internal";
import { createSpotifyAppClient } from "./client";
import { appFields } from "./connect";

const ISSUER = "https://accounts.spotify.com";

/** Only what listing a playlist's tracks needs. Everything else the tools read is public. */
const SCOPE = "playlist-read-private";

function appOf({ clientId, clientSecret }: Values) {
  if (!clientId || !clientSecret) {
    throw new Error("The Spotify app isn't complete.");
  }
  return createSpotifyAppClient({ clientId, clientSecret });
}

export const connection: OAuthSignIn = {
  kind: "oauth",
  oldFields: ["clientId", "clientSecret"],

  app: {
    fields: Object.keys(appFields),
    forTools: [],

    async check(app) {
      await appOf(app).signInAsApp();
    },
  },

  /** No PKCE: Spotify documents it only for apps without a secret, whose refresh then differs too. */
  signInPage: ({ app, redirectUri }: OAuthClient, { state }) =>
    `${ISSUER}/authorize?${new URLSearchParams({
      client_id: app.clientId ?? "",
      response_type: "code",
      redirect_uri: redirectUri,
      scope: SCOPE,
      state,
    })}`,

  async exchange({ app, redirectUri }, { code, issuer }) {
    // Spotify doesn't name itself today. Another service that does isn't Spotify.
    if (issuer !== undefined && issuer !== ISSUER) {
      throw new ToolError(
        "unauthorized",
        "Spotify was not connected, because the answer didn't come from Spotify. Press Connect again.",
      );
    }
    return appOf(app).exchange(code, redirectUri);
  },

  refresh: ({ app }, refreshToken) => appOf(app).refresh(refreshToken),

  revoke: ({ app }, { accessToken, refreshToken }) =>
    appOf(app).revoke(refreshToken ?? accessToken),
};
