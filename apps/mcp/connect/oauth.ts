import { readFields } from "@agent-tools/internal";
import { changeConnection, saveConnection } from "../db/connections";
import { neonKeyStore } from "../db/key-store";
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
  async start(userId, connector, repair) {
    const { service, fields } = connector;
    console.info(`OAuth ${service}: start requested`);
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
        ...(repair && { additionalScopes: repair.scopes }),
      },
    );
    const requestedScope =
      URL.parse(page)?.searchParams.get("scope") ?? undefined;
    await keepPending(
      userId,
      service,
      {
        ...pending,
        tied,
        requestedScope,
        existingScopes: repair?.existingScopes,
        connectedAt: repair?.connectedAt,
      },
      MINUTES_TO_SIGN_IN,
    );
    console.info(`OAuth ${service}: redirect ready`);
    return page;
  },

  async finish(userId, connector, sent) {
    const { service, label } = connector;
    console.info(`OAuth ${service}: callback received`);
    const state = sent.get("state") ?? "";
    const pending = await takePending(userId, service, state, {
      keepOnMismatch: true,
    });
    const {
      verifier,
      redirectUri,
      tied = {},
      requestedScope,
      existingScopes,
      connectedAt,
    } = pending;
    const code = takeCode(sent, label, requestedScope);
    const { steps, clientFor } = await stepsOf(userId, connector);
    const origin = { redirectUri, tied };
    console.info(`OAuth ${service}: exchanging code`);
    const tokens = await steps.exchange(clientFor(origin), {
      code,
      issuer: issuerIn(sent),
      verifier,
      ...(requestedScope !== undefined && { requestedScope }),
      ...(existingScopes !== undefined && { existingScopes }),
    });
    await saveConnection(
      userId,
      service,
      withTokens(origin, tokens),
      connectedAt,
    );
    console.info(`OAuth ${service}: connection saved`);
  },

  /** Ends the sign-in at the service first, so a failure there leaves it in place to try again. */
  async disconnect(userId, connector) {
    const { service, label } = connector;
    const { steps, clientFor } = await stepsOf(userId, connector);
    // Under the lock, so a refresh can't leave a new token behind that nobody ends.
    await changeConnection(userId, service, async (current) => {
      const { accessToken = "", refreshToken } = current;
      const client = clientFor(originOf(current));
      await steps.revoke(client, { accessToken, refreshToken });
      return undefined;
    });
    return { text: `${label} is disconnected.` };
  },
};
