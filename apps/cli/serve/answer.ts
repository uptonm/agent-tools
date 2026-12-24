import { homeBoxConnectors } from "@agent-tools/catalog/home-box";
import {
  attempt,
  type HomeBoxAsk,
  type KeyStore,
  type OAuthClient,
  type OAuthSignIn,
  type PasswordSignIn,
  type SignInStep,
  ToolError,
  type ToolResult,
} from "@agent-tools/internal";
import { lookAt, type Search } from "./search";

/** The keys that came with a request, for its own user and service only. */
const keysIn = (ask: Extract<HomeBoxAsk, { saved: unknown }>): KeyStore => ({
  async read(userId, service) {
    if (userId !== ask.userId || service !== ask.service) {
      throw new ToolError("missing_key", `No ${service} keys were sent.`);
    }
    return ask.saved;
  },
});

const UNKNOWN: ToolResult = {
  ok: false,
  error: {
    code: "home_box_outdated",
    message: "The machine at home can't do that.",
  },
};

/** Asks the service for tokens, or ends a sign-in. Nothing else on this box sees them. */
async function runStep(
  signIn: OAuthSignIn | PasswordSignIn,
  client: OAuthClient,
  step: SignInStep,
): Promise<unknown> {
  if (signIn.kind === "password") {
    if (step.name === "refresh" && signIn.refresh) {
      return signIn.refresh(client, step.refreshToken);
    }
    throw new Error(`A sign-in with a password has no ${step.name}.`);
  }
  switch (step.name) {
    case "exchange":
      return signIn.exchange(client, { ...step, issuer: step.issuer });
    case "refresh":
      return signIn.refresh(client, step.refreshToken);
    case "revoke":
      await signIn.revoke(client, step);
      return null;
  }
}

/** Does what the hosted app asks, with the connectors marked for the home box and no others. */
export async function answer(
  ask: HomeBoxAsk,
  search: Search,
): Promise<{ known: boolean; result: ToolResult }> {
  if (ask.kind === "hello") {
    return { known: true, result: { ok: true, output: null } };
  }
  const connector = homeBoxConnectors.find(
    ({ service }) => service === ask.service,
  );
  if (ask.kind === "sign-in") {
    const signIn = connector?.connection;
    if (!signIn || signIn.kind === "installed") {
      return { known: false, result: UNKNOWN };
    }
    return {
      known: true,
      result: await attempt(
        () => runStep(signIn, ask.client, ask.step),
        logUnexpected,
      ),
    };
  }
  if (ask.kind === "log-in") {
    const signIn = connector?.connection;
    if (signIn?.kind !== "password") return { known: false, result: UNKNOWN };
    const run = () => signIn.signIn(ask.settings, ask.entered);
    return { known: true, result: await attempt(run, logUnexpected) };
  }
  if (ask.kind === "find" || ask.kind === "look") {
    const find = connector?.find;
    if (!find) return { known: false, result: UNKNOWN };
    const run = () =>
      ask.kind === "find" ? search(find) : lookAt(ask.address, find);
    return { known: true, result: await attempt(run, logUnexpected) };
  }
  const context = { userId: ask.userId, keys: keysIn(ask) };
  if (ask.kind === "check") {
    if (!connector) return { known: false, result: UNKNOWN };
    return {
      known: true,
      result: await attempt(() => connector.status(context), logUnexpected),
    };
  }
  const tool = connector?.tools.find(({ name }) => name === ask.tool);
  if (tool?.effect !== ask.effect) return { known: false, result: UNKNOWN };
  const { ownHosts } = ask;
  const forTool = ownHosts
    ? { ...context, ownHosts: async () => ownHosts }
    : context;
  return {
    known: true,
    result: await attempt(() => tool.run(ask.input, forTool), logUnexpected),
  };
}

/** Only the kind of error. Its message could hold a key or what a device said. */
function logUnexpected(error: unknown): string {
  const kind = error instanceof Error ? error.name : "unknown";
  console.error(`Unexpected: ${kind}`);
  return `The machine at home failed (${kind}).`;
}
