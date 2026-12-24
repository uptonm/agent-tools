import { deviceAddress, type OAuthSignIn } from "@agent-tools/internal";
import { signInFields } from "./connect";
import { clientIdOf, signIn } from "./sign-in";

/** Signing in at the user's own Home Assistant. */
export const connection: OAuthSignIn = {
  ...signIn,
  kind: "oauth",
  oldFields: ["token"],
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
};
