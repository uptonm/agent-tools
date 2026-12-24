import { createHash } from "node:crypto";
import {
  type BrowserSignIn,
  readFields,
  ToolError,
} from "@agent-tools/internal";
import { ACCESS, ALL_ACCESS, accessIn } from "./access";
import { requestToken, revokeToken } from "./client";
import { clientFields, signInField } from "./connect";

const CONSENT_PAGE = "https://accounts.google.com/o/oauth2/v2/auth";

export const signIn: BrowserSignIn = {
  field: "refreshToken",

  async start(context, { state, verifier, redirectUri }) {
    const { clientId } = await readFields("google", clientFields, context);
    const query = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: ALL_ACCESS.map((access) => ACCESS[access].scope).join(" "),
      // Together these make Google send a refresh token every time.
      access_type: "offline",
      prompt: "consent",
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    });
    return `${CONSENT_PAGE}?${query}`;
  },

  async finish(context, code, { verifier, redirectUri }) {
    const client = await readFields("google", clientFields, context);
    const token = await requestToken(client, {
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
    });
    // Not revoked: that would also end the sign-in that is saved already.
    if (accessIn(token.scope ?? "").length === 0) {
      throw new ToolError(
        "unauthorized",
        "No box was ticked on Google's page, so nothing was connected.",
      );
    }
    if (!token.refresh_token) {
      throw new ToolError("upstream", "Google sent no refresh token.");
    }
    return token.refresh_token;
  },

  async end(context) {
    const { refreshToken } = await readFields("google", signInField, context);
    await revokeToken(refreshToken);
  },
};
