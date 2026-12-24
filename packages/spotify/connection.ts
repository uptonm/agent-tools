import {
  type OAuthClient,
  type OAuthSignIn,
  ToolError,
  type Values,
} from "@agent-tools/internal";
import { createSpotifyAppClient } from "./client";
import { appFields } from "./connect";

const ISSUER = "https://accounts.spotify.com";

/**
 * Everything to ask for, so that nobody has to connect again when the tools
 * that play music and change playlists come. Today's only need the first one,
 * to list a playlist's tracks. Everything else that they read is public.
 */
const SCOPES = [
  "playlist-read-private",
  "playlist-read-collaborative",
  "playlist-modify-private",
  "playlist-modify-public",
  "user-library-read",
  "user-library-modify",
  "user-follow-read",
  "user-follow-modify",
  "user-read-playback-state",
  "user-modify-playback-state",
];

function appOf({ clientId, clientSecret }: Values) {
  if (!clientId || !clientSecret) {
    throw new Error("The Spotify app isn't complete.");
  }
  return createSpotifyAppClient({ clientId, clientSecret });
}

export const connection: OAuthSignIn = {
  kind: "oauth",
  oldFields: ["clientId", "clientSecret"],
  pageNote:
    "Spotify will ask for more than the tools can do today: also to control what's playing, and to change your playlists and your library. The tools for that come later.",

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
      scope: SCOPES.join(" "),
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
