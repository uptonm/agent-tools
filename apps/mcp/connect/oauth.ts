import { createHash } from "node:crypto";
import {
  type Connector,
  type OAuthSignIn,
  readFields,
} from "@agent-tools/internal";
import {
  changeConnection,
  readConnection,
  saveConnection,
} from "../db/connections";
import { neonKeyStore } from "../db/key-store";
import { clientOf, withTokens } from "./oauth-tokens";
import {
  createPending,
  issuerIn,
  keepPending,
  takeCode,
  takePending,
} from "./pending";
import type { Way } from "./way";

/** Connecting a service by signing in on its page, with OAuth. */

const MINUTES_TO_SIGN_IN = 10;

function signInOf({ connection, label }: Connector): OAuthSignIn {
  if (connection?.kind !== "oauth") throw new Error(`${label} has no OAuth.`);
  return connection;
}

export const oauth: Way = {
  async start(userId, connector) {
    const { service, fields } = connector;
    // Says which setting is missing, for a service that needs one first.
    await readFields(service, fields, { userId, keys: neonKeyStore });
    const pending = await createPending(service);
    const { state, verifier, redirectUri } = pending;
    const page = await signInOf(connector).signInPage(
      await clientOf(userId, connector, redirectUri),
      {
        state,
        challenge: createHash("sha256").update(verifier).digest("base64url"),
      },
    );
    await keepPending(userId, service, pending, MINUTES_TO_SIGN_IN);
    return page;
  },

  async finish(userId, connector, sent) {
    const { service, label } = connector;
    const state = sent.get("state") ?? "";
    const { verifier, redirectUri } = await takePending(userId, service, state);
    const code = takeCode(sent, label);
    const tokens = await signInOf(connector).exchange(
      await clientOf(userId, connector, redirectUri),
      { code, issuer: issuerIn(sent), verifier },
    );
    await saveConnection(userId, service, withTokens({ redirectUri }, tokens));
  },

  /** Ends the sign-in at the service first, so a failure there leaves it in place to try again. */
  async disconnect(userId, connector) {
    const { service, label } = connector;
    const saved = await readConnection(userId, service);
    const client = await clientOf(userId, connector, saved?.redirectUri);
    // Under the lock, so a refresh can't leave a new token behind that nobody ends.
    await changeConnection(userId, service, async (current) => {
      const { accessToken = "", refreshToken } = current;
      await signInOf(connector).revoke(client, { accessToken, refreshToken });
      return undefined;
    });
    return { text: `${label} is disconnected.` };
  },
};
