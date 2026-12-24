import type { Connector } from "@agent-tools/internal";
import { removeField, saveField } from "../db/key-store";
import { toolContext } from "../tool-context";
import { createPending, keepPending, takeCode, takePending } from "./pending";
import type { Way } from "./way";

/**
 * The older kind of OAuth sign-in, for a connector with a `signIn`. It keeps
 * the result among what the user typed in. Goes away with the last `signIn`.
 */

const MINUTES_TO_SIGN_IN = 10;

function signInOf({ signIn, label }: Connector) {
  if (!signIn) throw new Error(`${label} has no browser sign-in.`);
  return signIn;
}

export const browserSignIn: Way = {
  async start(userId, connector) {
    const pending = await createPending(connector.service);
    const context = toolContext(userId, connector);
    const page = await signInOf(connector).start(context, pending);
    await keepPending(userId, connector.service, pending, MINUTES_TO_SIGN_IN);
    return page;
  },

  async finish(userId, connector, sent) {
    const { service, label } = connector;
    const { field, finish } = signInOf(connector);
    const state = sent.get("state") ?? "";
    const pending = await takePending(userId, service, state);
    const code = takeCode(sent, label);
    const context = toolContext(userId, connector);
    await saveField(
      userId,
      service,
      field,
      await finish(context, code, pending),
    );
  },

  /** Ends the sign-in at the service first, so a failure there leaves it in place to try again. */
  async disconnect(userId, connector) {
    const { field, end } = signInOf(connector);
    await end(toolContext(userId, connector));
    await removeField(userId, connector.service, field);
    return { text: `${connector.label} is disconnected.` };
  },
};
