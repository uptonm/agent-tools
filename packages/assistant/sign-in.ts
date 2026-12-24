import type { SignInSteps } from "@agent-tools/internal";
import { askForTokens, endSignIn } from "./client";
import { signInFields } from "./connect";

const EXPIRED =
  "The sign-in at Home Assistant has ended. Connect it again on the Connectors page. It may have been removed there, or not used for 90 days.";
const REFUSED =
  "Home Assistant didn't accept this sign-in. Press Connect again.";

/**
 * Nothing is registered at Home Assistant: a client's ID is the address of its
 * website, and Home Assistant only sends the browser back to that same address.
 * https://developers.home-assistant.io/docs/auth_api
 */
export const clientIdOf = (redirectUri: string) =>
  `${new URL(redirectUri).origin}/`;

/** What the machine at home does of signing in. The page to open is in connection.ts. */
export const signIn = {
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
} satisfies SignInSteps;
