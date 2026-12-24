import type { Connector } from "@agent-tools/internal";
import { ToolError } from "@agent-tools/internal";
import { attempt } from "./attempt";
import { removeField, saveField } from "./db/key-store";
import { createPending, keepPending, takePending } from "./pending";
import { toolContext } from "./tool-context";

/** Connecting a service on its own page, and disconnecting it again. */

const MINUTES_TO_SIGN_IN = 10;

function signInOf({ signIn, label }: Connector) {
  if (!signIn) throw new Error(`${label} has no browser sign-in.`);
  return signIn;
}

/** Remembers a new sign-in in this browser, and returns the page to go to. */
export function startSignIn(userId: string, connector: Connector) {
  return attempt(async () => {
    const pending = await createPending(connector.service);
    const context = toolContext(userId, connector);
    const page = await signInOf(connector).start(context, pending);
    await keepPending(userId, connector.service, pending, MINUTES_TO_SIGN_IN);
    return page;
  });
}

/** Checks what the service sent the browser back with, and saves the result. */
export function finishSignIn(
  userId: string,
  connector: Connector,
  answer: URLSearchParams,
) {
  return attempt(async () => {
    const { service, label } = connector;
    const { field, finish } = signInOf(connector);
    const state = answer.get("state") ?? "";
    const pending = await takePending(userId, service, state);
    const code = answer.get("code");
    if (!code) {
      throw new ToolError(
        "unauthorized",
        `${label} was not connected, because access was not allowed.`,
      );
    }
    const context = toolContext(userId, connector);
    await saveField(
      userId,
      service,
      field,
      await finish(context, code, pending),
    );
  });
}

/** Ends the sign-in at the service first, so a failure there leaves it in place to try again. */
export function endSignIn(userId: string, connector: Connector) {
  return attempt(async () => {
    const { field, end } = signInOf(connector);
    await end(toolContext(userId, connector));
    await removeField(userId, connector.service, field);
  });
}
