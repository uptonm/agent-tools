import {
  type Connector,
  type OAuthClient,
  type OAuthSignIn,
  type Tokens,
  ToolError,
  type Values,
} from "@agent-tools/internal";
import { changeConnection, readConnection } from "../db/connections";
import { serverAppOf, settingsOf } from "./saved";

/** Access tokens are replaced this long before they expire, so one lasts through a call. */
const MARGIN_MS = 5 * 60_000;

/**
 * `redirectUri` is the one that the user signed in with. Call this before
 * `changeConnection`, never in it: see there.
 */
export async function clientOf(
  userId: string,
  connector: Connector,
  redirectUri = "",
): Promise<OAuthClient> {
  const [app, settings] = await Promise.all([
    serverAppOf(connector),
    settingsOf(userId, connector),
  ]);
  return { app, settings, redirectUri };
}

/** What to save, given what was saved before. A service may leave out a refresh token that stays the same. */
export function withTokens(
  { redirectUri = "", refreshToken: oldRefreshToken }: Values,
  { accessToken, refreshToken = oldRefreshToken, expiresIn }: Tokens,
): Values {
  return {
    redirectUri,
    accessToken,
    ...(refreshToken && { refreshToken }),
    ...(expiresIn !== undefined && {
      expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
    }),
  };
}

const isFresh = ({ expiresAt }: Values) =>
  !expiresAt || Date.parse(expiresAt) - Date.now() > MARGIN_MS;

/**
 * An access token that works, or undefined when the user isn't connected.
 *
 * A service may take each refresh token only once. So whoever refreshes holds
 * the row until the new pair is saved, and whoever waited for it finds that
 * pair instead of spending the old one again.
 */
export async function readAccessToken(
  userId: string,
  connector: Connector,
  { refresh }: OAuthSignIn,
): Promise<string | undefined> {
  const { service, label } = connector;
  const saved = await readConnection(userId, service);
  if (!saved || isFresh(saved)) return saved?.accessToken;

  const client = await clientOf(userId, connector, saved.redirectUri);
  const renewed = await changeConnection(userId, service, async (current) => {
    if (isFresh(current)) return current;
    const { refreshToken } = current;
    if (!refreshToken) {
      throw new ToolError(
        "unauthorized",
        `The sign-in at ${label} has ended. Connect it again on the Connectors page.`,
      );
    }
    return withTokens(current, await refresh(client, refreshToken));
  });
  return renewed?.accessToken;
}
