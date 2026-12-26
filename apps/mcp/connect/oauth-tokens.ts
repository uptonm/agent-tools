import {
  addressFields,
  type Connector,
  type Tokens,
  ToolError,
  type Values,
} from "@agent-tools/internal";
import { z } from "zod";
import { changeConnection, readConnection } from "../db/connections";
import { pick, settingsOf } from "./saved";
import { type Origin, stepsOf } from "./steps";

/** Access tokens are replaced this long before they expire, so one lasts through a call. */
const MARGIN_MS = 5 * 60_000;

const tiedSchema = z.record(z.string(), z.string());

/** How a saved sign-in was made. */
export const originOf = ({
  redirectUri = "",
  tied = "{}",
}: Values): Origin => ({
  redirectUri,
  tied: tiedSchema.parse(JSON.parse(tied)),
});

/** The settings that a sign-in at this service is tied to: where its tokens go. */
export const tiedSettings = (connector: Connector, settings: Values): Values =>
  pick(settings, addressFields(connector.fields));

/** What to save. */
export function withTokens(
  { redirectUri, tied }: Origin,
  { accessToken, refreshToken, expiresIn, grantedScopes }: Tokens,
): Values {
  return {
    redirectUri,
    tied: JSON.stringify(tied),
    accessToken,
    ...(grantedScopes !== undefined && { grantedScopes }),
    ...(refreshToken && { refreshToken }),
    ...(expiresIn !== undefined && {
      expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
    }),
  };
}

const isFresh = ({ expiresAt }: Values) =>
  !expiresAt || Date.parse(expiresAt) - Date.now() > MARGIN_MS;

/** Throws when the user has since changed where the tokens would go. */
async function checkTies(
  userId: string,
  connector: Connector,
  { tied }: Origin,
): Promise<void> {
  const addresses = addressFields(connector.fields);
  if (addresses.length === 0) return;
  const settings = await settingsOf(userId, connector);
  const changed = addresses.find((name) => settings[name] !== tied[name]);
  if (changed === undefined) return;
  const { label } = connector.fields[changed] ?? { label: changed };
  throw new ToolError(
    "unauthorized",
    `The ${connector.label} ${label} changed since you connected. Connect it again on the Connectors page.`,
  );
}

/**
 * What tools get of a sign-in: an access token that works, and the settings
 * that say where it may go. Undefined when the user isn't connected.
 *
 * A service may take each refresh token only once. So whoever refreshes holds
 * the row until the new pair is saved, and whoever waited for it finds that
 * pair instead of spending the old one again. With `skipLocked` nobody waits,
 * and it returns undefined: for when nobody needs the token right now.
 */
export async function readSignIn(
  userId: string,
  connector: Connector,
  options?: { skipLocked: true },
): Promise<Values | undefined> {
  const { service, label } = connector;
  const saved = await readConnection(userId, service);
  if (!saved) return undefined;
  await checkTies(userId, connector, originOf(saved));
  if (isFresh(saved)) return forTools(saved);

  const { steps, clientFor } = await stepsOf(userId, connector);
  const renew = async (current: Values): Promise<Values> => {
    if (isFresh(current)) return current;
    const { refreshToken } = current;
    if (!refreshToken) {
      throw new ToolError(
        "unauthorized",
        `The sign-in at ${label} has ended. Connect it again on the Connectors page.`,
      );
    }
    const origin = originOf(current);
    // The service may leave out a refresh token that stays the same.
    const tokens = await steps.refresh(clientFor(origin), refreshToken);
    return {
      ...withTokens(origin, {
        ...tokens,
        refreshToken: tokens.refreshToken ?? refreshToken,
        grantedScopes: tokens.grantedScopes ?? current.grantedScopes,
      }),
      ...(current.authorizationId && {
        authorizationId: current.authorizationId,
      }),
    };
  };
  const renewed = await changeConnection(userId, service, renew, options);
  return renewed && forTools(renewed);
}

function forTools(saved: Values): Values {
  const { accessToken = "", grantedScopes, authorizationId } = saved;
  return {
    ...originOf(saved).tied,
    accessToken,
    ...(grantedScopes !== undefined && { grantedScopes }),
    ...(authorizationId && { authorizationId }),
  };
}
