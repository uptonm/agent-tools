import type {
  Connector,
  OAuthClient,
  OAuthSignIn,
  Values,
} from "@agent-tools/internal";
import { stepsOnHomeBox } from "../home-box/steps";
import { serverAppOf, settingsOf } from "./saved";

/** What one sign-in keeps of how it was made. Its tokens never go anywhere else. */
export interface Origin {
  readonly redirectUri: string;
  /** The settings it's tied to. */
  readonly tied: Values;
}

export type RemoteSteps = Pick<OAuthSignIn, "exchange" | "refresh" | "revoke">;

export function signInOf({ connection, label }: Connector): OAuthSignIn {
  if (connection?.kind !== "oauth") throw new Error(`${label} has no OAuth.`);
  return connection;
}

/**
 * The steps of a connector's sign-in, ready to run, and the client to run each
 * with. For a service on the home network they run on the home box.
 *
 * Everything that needs the database happens in here. So call this before
 * `changeConnection`, never in it: see there. What it returns is safe there.
 */
export async function stepsOf(userId: string, connector: Connector) {
  const [app, settings] = await Promise.all([
    serverAppOf(connector),
    settingsOf(userId, connector),
  ]);
  const signIn = signInOf(connector);
  const steps: RemoteSteps =
    connector.runsOn === "home-box"
      ? await stepsOnHomeBox(userId, connector)
      : signIn;
  return {
    signIn,
    steps,
    settings,
    clientFor: ({ redirectUri, tied }: Origin): OAuthClient => ({
      app,
      settings: { ...settings, ...tied },
      redirectUri,
    }),
  };
}
