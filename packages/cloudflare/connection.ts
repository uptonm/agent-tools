import { type OAuthSignIn, ToolError } from "@agent-tools/internal";
import {
  checkClient,
  end,
  exchange,
  refresh,
  revoke,
  signInPage,
} from "./oauth";
import { OPTIONAL_SCOPES, TOOL_SCOPES } from "./scopes";

export const connection: OAuthSignIn = {
  kind: "oauth",

  app: {
    fields: ["clientId", "clientSecret"],
    // The access token is enough.
    forTools: [],
    check: checkClient,
  },

  signInPage: (client, ask) =>
    signInPage(client, ask, {
      scopes: { ...TOOL_SCOPES, ...OPTIONAL_SCOPES },
      isKept: true,
    }),

  async exchange(client, answer) {
    const { tokens, problem } = await exchange(client, answer, TOOL_SCOPES);
    const { refreshToken, expiresIn } = tokens;
    const wouldLast = refreshToken !== undefined && expiresIn !== undefined;
    if (!problem && wouldLast) return tokens;
    const { code, message } =
      problem ??
      new ToolError(
        "upstream",
        "Cloudflare sent no refresh token, or didn't say how long the sign-in lasts, so this wouldn't last. Add the grant type Refresh Token to the client on Cloudflare, then connect again.",
      );
    const warning = await end(client.app, tokens);
    throw new ToolError(code, warning ? `${message} ${warning}` : message);
  },

  refresh,
  revoke: ({ app }, tokens) => revoke(app, tokens),
};
