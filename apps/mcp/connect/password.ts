import {
  type Connector,
  type PasswordSignIn,
  type SignedIn,
  signedInSchema,
  type Tokens,
  type Values,
} from "@agent-tools/internal";
import { removeConnection, saveConnection } from "../db/connections";
import { type Changes, changeFields } from "../db/key-store";
import { runOnHomeBox } from "../home-box/call";
import { replaceWith } from "./new-settings";
import { tiedSettings, withTokens } from "./oauth-tokens";

/** Signing in with a password that's typed in once, at a service at home. It's never saved. */

export function passwordSignInOf({
  connection,
  label,
}: Connector): PasswordSignIn {
  if (connection?.kind === "password") return connection;
  throw new Error(`${label} takes no password.`);
}

/** Sends what the user typed in to the service, by way of the home box. */
export async function signInWith(
  userId: string,
  { service, label }: Connector,
  settings: Values,
  entered: Values,
): Promise<SignedIn> {
  const output = await runOnHomeBox(
    userId,
    { kind: "log-in", service, settings, entered },
    { name: `the sign-in at ${label}`, isRead: true },
  );
  return signedInSchema.parse(output);
}

/** Keeps the tokens with the settings they are for, and forgets a password from before. */
export async function saveSignIn(
  userId: string,
  connector: Connector,
  settings: Values,
  tokens: Tokens,
): Promise<void> {
  const { service } = connector;
  const origin = { redirectUri: "", tied: tiedSettings(connector, settings) };
  await saveConnection(userId, service, withTokens(origin, tokens));
  const entered = Object.entries(settings).map(([name, value]) => [
    name,
    value || undefined,
  ]);
  await changeFields(userId, service, () => ({
    ...Object.fromEntries(entered),
    ...withoutOld(connector),
  }));
}

const withoutOld = ({ connection }: Connector): Changes =>
  Object.fromEntries(
    (connection?.oldFields ?? []).map((name) => [name, undefined]),
  );

/** Forgets the token and all settings. The service can't end a token by itself. */
export async function forgetSignIn(
  userId: string,
  connector: Connector,
): Promise<void> {
  const { service } = connector;
  await removeConnection(userId, service);
  await changeFields(userId, service, () => ({
    ...replaceWith(connector, {}),
    ...withoutOld(connector),
  }));
}
