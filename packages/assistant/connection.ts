import { deviceAddress, type OAuthSignIn } from "@agent-tools/internal";
import { askForTokens, endSignIn } from "./client";
import { signInFields } from "./connect";

/**
 * Signing in at the user's own Home Assistant. Nothing is registered there: a
 * client's ID is the address of its website, and Home Assistant only sends the
 * browser back to that same address.
 * https://developers.home-assistant.io/docs/auth_api
 */

const clientIdOf = (redirectUri: string) => `${new URL(redirectUri).origin}/`;

const EXPIRED =
  "The sign-in at Home Assistant has ended. Connect it again on the Connectors page. It may have been removed there, or not used for 90 days.";
const REFUSED =
  "Home Assistant didn't accept this sign-in. Press Connect again.";

export const connection: OAuthSignIn = {
  kind: "oauth",
  oldFields: ["token"],
  tiedTo: ["address"],
  signInPage({ settings, redirectUri }, { state, challenge }) {
    const query = new URLSearchParams({
      response_type: "code",
      client_id: clientIdOf(redirectUri),
      redirect_uri: redirectUri,
      state,
      // Home Assistant ignored these until some time in 2026.
      code_challenge: challenge,
      code_challenge_method: "S256",
    });
    const device = { ...signInFields(settings), label: "Home Assistant" };
    return `${deviceAddress(device)}/auth/authorize?${query}`;
  },
  // Home Assistant sends no issuer.
  exchange: ({ settings, redirectUri }, { code, verifier }) =>
    askForTokens(
      signInFields(settings),
      {
        grant_type: "authorization_code",
        client_id: clientIdOf(redirectUri),
        code,
        code_verifier: verifier,
      },
      REFUSED,
    ),
  /** Home Assistant keeps the refresh token as it is, and leaves it out. */
  refresh: ({ settings, redirectUri }, refreshToken) =>
    askForTokens(
      signInFields(settings),
      {
        grant_type: "refresh_token",
        client_id: clientIdOf(redirectUri),
        refresh_token: refreshToken,
      },
      EXPIRED,
    ),
  /** Ends its access tokens as well. */
  async revoke({ settings }, { refreshToken }) {
    if (refreshToken) await endSignIn(signInFields(settings), refreshToken);
  },
};
