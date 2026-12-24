import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Connector, PendingSignIn } from "@agent-tools/internal";
import { ToolError } from "@agent-tools/internal";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { attempt } from "./attempt";
import { neonKeyStore, removeField, saveField } from "./db/key-store";
import { open, seal } from "./sealed";

/** Connecting a service on its own page, and disconnecting it again. */

const MINUTES_TO_SIGN_IN = 10;

const pendingSchema = z.object({
  state: z.string(),
  verifier: z.string(),
  redirectUri: z.url(),
});

const cookieOf = (service: string) => `sign-in-${service}`;
const callbackOf = (service: string) => `/connectors/${service}/callback`;

function signInOf({ signIn, label }: Connector) {
  if (!signIn) throw new Error(`${label} has no browser sign-in.`);
  return signIn;
}

/** Remembers a new sign-in in this browser, and returns the page to go to. */
export async function startSignIn(userId: string, connector: Connector) {
  const { service } = connector;
  const incoming = await headers();
  const protocol = incoming.get("x-forwarded-proto") ?? "https";
  const pending: PendingSignIn = {
    state: randomBytes(32).toString("base64url"),
    verifier: randomBytes(32).toString("base64url"),
    // The service only accepts an address that was registered with it.
    redirectUri: `${protocol}://${incoming.get("host")}${callbackOf(service)}`,
  };
  return attempt(async () => {
    const context = { userId, keys: neonKeyStore };
    const page = await signInOf(connector).start(context, pending);
    const sealed = seal(userId, cookieOf(service), JSON.stringify(pending));
    (await cookies()).set(cookieOf(service), sealed, {
      httpOnly: true,
      secure: protocol === "https",
      // Not strict: the browser comes back from another site.
      sameSite: "lax",
      path: callbackOf(service),
      maxAge: MINUTES_TO_SIGN_IN * 60,
    });
    return page;
  });
}

/** Takes the pending sign-in out of this browser, so it only works once. */
async function takePending(userId: string, service: string, state: string) {
  const name = cookieOf(service);
  const jar = await cookies();
  const text = open(userId, name, jar.get(name)?.value ?? "");
  jar.delete({ name, path: callbackOf(service) });
  const pending = text && pendingSchema.parse(JSON.parse(text));
  const isSame =
    pending &&
    pending.state.length === state.length &&
    timingSafeEqual(Buffer.from(pending.state), Buffer.from(state));
  if (isSame) return pending;
  throw new ToolError(
    "unauthorized",
    "This sign-in was not started here, or it took too long. Press Connect again.",
  );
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
    const context = { userId, keys: neonKeyStore };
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
    await end({ userId, keys: neonKeyStore });
    await removeField(userId, connector.service, field);
  });
}
