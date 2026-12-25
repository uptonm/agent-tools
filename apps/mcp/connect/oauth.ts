import { readFields } from "@agent-tools/internal";
import { changeConnection, saveConnection } from "../db/connections";
import { neonKeyStore } from "../db/key-store";
import { removeKeptSignIn } from "../kept-sign-in";
import { originOf, tiedSettings, withTokens } from "./oauth-tokens";
import {
  challengeOf,
  createPending,
  issuerIn,
  keepPending,
  takeCode,
  takePending,
} from "./pending";
import { signInOf, stepsOf } from "./steps";
import type { Way } from "./way";

/** Connecting a service by signing in on its page, with OAuth. */

const MINUTES_TO_SIGN_IN = 10;

export const oauth: Way = {
  async start(userId, connector) {
    const { service, fields } = connector;
    // Says which setting is missing, for a service that needs one first.
    await readFields(service, fields, { userId, keys: neonKeyStore });
    const pending = await createPending(service);
    const { state, verifier, redirectUri } = pending;
    const { settings, clientFor } = await stepsOf(userId, connector);
    const tied = tiedSettings(connector, settings);
    // First, so nothing is left behind when the service has to be asked and fails.
    const page = await signInOf(connector).signInPage(
      clientFor({ redirectUri, tied }),
      {
        state,
        challenge: challengeOf(verifier),
      },
    );
    await keepPending(
      userId,
      service,
      { ...pending, tied },
      MINUTES_TO_SIGN_IN,
    );
    return page;
  },

  async finish(userId, connector, sent) {
    const { service, label } = connector;
    const state = sent.get("state") ?? "";
    const pending = await takePending(userId, service, state);
    const { verifier, redirectUri, tied = {} } = pending;
    const code = takeCode(sent, label);
    const { steps, clientFor } = await stepsOf(userId, connector);
    const origin = { redirectUri, tied };
    const tokens = await steps.exchange(clientFor(origin), {
      code,
      issuer: issuerIn(sent),
      verifier,
    });
    // It replaces the old one, so no copy of that stays in use.
    await removeKeptSignIn(userId, service);
    await saveConnection(userId, service, withTokens(origin, tokens));
  },

  /** Ends the sign-in at the service first, so a failure there leaves it in place to try again. */
  async disconnect(userId, connector) {
    const { service, label } = connector;
    const { steps, clientFor } = await stepsOf(userId, connector);
    // The copy first, so nothing uses it once this says that it's over.
    const isGone = await removeKeptSignIn(userId, service);
    // Under the lock, so a refresh can't leave a new token behind that nobody ends.
    await changeConnection(userId, service, async (current) => {
      const { accessToken = "", refreshToken } = current;
      const client = clientFor(originOf(current));
      await steps.revoke(client, { accessToken, refreshToken });
      return undefined;
    });
    const left = isGone
      ? ""
      : ` A copy of the sign-in may still be in Vercel's cache for up to 6 hours. ${label} doesn't take it any more.`;
    return { text: `${label} is disconnected.${left}` };
  },
};
