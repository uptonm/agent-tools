import {
  type OAuthSignIn,
  type SetupStep,
  ToolError,
} from "@agent-tools/internal";
import { appFields } from "./connect";
import { checkClient, exchange, refresh, revoke, signInPage } from "./oauth";
import { TOOL_SCOPES } from "./scopes";

/** How the owner makes the server's OAuth client. */
const steps = (redirectUri: string): readonly SetupStep[] => [
  {
    text: "Under Manage Account, OAuth clients, select Create client. Name it agent-tools.",
    link: "https://dash.cloudflare.com/?to=/:account/oauth-clients",
    hasSecret: false,
  },
  {
    text: "Pick the response type Code, the grant types Authorization Code and Refresh Token, and the token authentication method Client Secret Basic.",
    hasSecret: false,
  },
  {
    text: "Enter this as the redirect URL, then select Continue.",
    copy: redirectUri,
    hasSecret: false,
  },
  {
    text: `Add these permissions, all of them required: ${Object.values(TOOL_SCOPES).join("; ")}.`,
    hasSecret: false,
  },
  {
    text: "Select Create client. Cloudflare shows the client secret once: enter it here, with the client ID. Leave the client private, so only members of your account can use it.",
    hasSecret: true,
  },
];

export const connection: OAuthSignIn = {
  kind: "oauth",

  app: {
    fields: appFields,
    // The access token is enough.
    forTools: [],
    steps: ({ connected }) => steps(connected),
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
