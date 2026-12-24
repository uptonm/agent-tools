import { type OAuthSignIn, ToolError } from "@agent-tools/internal";
import { checkClient, exchange, refresh, revoke, signInPage } from "./oauth";
import { TOOL_SCOPES } from "./scopes";

export const connection: OAuthSignIn = {
  kind: "oauth",

  app: {
    fields: ["clientId", "clientSecret"],
    // The access token is enough.
    forTools: [],
    check: checkClient,
  },

  signInPage: (client, ask) =>
    signInPage(client, ask, { scopes: TOOL_SCOPES, isKept: true }),

  async exchange(client, answer) {
    const tokens = await exchange(client, answer, TOOL_SCOPES);
    if (tokens.refreshToken) return tokens;
    await revoke(client.app, tokens);
    throw new ToolError(
      "upstream",
      "Cloudflare sent no refresh token, so this wouldn't last. Add the grant type Refresh Token to the client on Cloudflare, then connect again.",
    );
  },

  refresh,
  revoke: ({ app }, tokens) => revoke(app, tokens),
};
