import { type OAuthSignIn, ToolError } from "@agent-tools/internal";
import {
  checkClient,
  end,
  exchange,
  refresh,
  revoke,
  signInPage,
} from "./oauth";
import {
  ARTIFACT_SCOPES,
  ARTIFACT_TOKEN_PERMISSIONS,
  hasArtifactGrant,
  OPTIONAL_SCOPES,
  TOOL_SCOPES,
} from "./scopes";

const requestedScopes = ({
  settings,
}: Parameters<OAuthSignIn["signInPage"]>[0]) => ({
  ...TOOL_SCOPES,
  ...OPTIONAL_SCOPES,
  ...(settings.provisionArtifacts === "yes" && ARTIFACT_SCOPES),
});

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
      scopes: requestedScopes(client),
      isKept: true,
    }),

  async exchange(client, answer) {
    const { tokens, problem: required } = await exchange(
      client,
      answer,
      TOOL_SCOPES,
    );
    const { refreshToken, expiresIn } = tokens;
    const granted = tokens.grantedScopes ?? answer.requestedScope;
    const requestedArtifacts =
      answer.requestedScope === undefined
        ? client.settings.provisionArtifacts === "yes"
        : hasArtifactGrant(answer.requestedScope);
    const missingArtifactGrant =
      requestedArtifacts && granted !== undefined && !hasArtifactGrant(granted);
    const problem =
      required ??
      (missingArtifactGrant
        ? new ToolError("unauthorized", ARTIFACT_TOKEN_PERMISSIONS)
        : undefined);
    const wouldLast = refreshToken !== undefined && expiresIn !== undefined;
    if (!problem && wouldLast) return { ...tokens, grantedScopes: granted };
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
