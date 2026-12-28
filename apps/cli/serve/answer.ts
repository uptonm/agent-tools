import { servedConnectors } from "@agent-tools/catalog/serve";
import {
  attempt,
  checkApiTarget,
  type HomeBoxAsk,
  homeApiDeadline,
  type KeyStore,
  type OAuthClient,
  type SignInStep,
  type SignInSteps,
  sendApiAtHome,
  ToolError,
  type ToolResult,
} from "@agent-tools/internal";
import { readUsageHistory } from "@agent-tools/t3-code/usage-history";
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
  signIn: SignInSteps,
  client: OAuthClient,
  step: SignInStep,
): Promise<unknown> {
  if ("logIn" in signIn) {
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
  ownAddresses: readonly string[],
): Promise<{ known: boolean; result: ToolResult }> {
  if (ask.kind === "relay") {
    // Build only a tools/call. The hosted adapter opens the arguments and
    // supplies protocol metadata and OAuth after verifying the reply.
    const output = {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: ask.tool, arguments: ask.payload },
    };
    return { known: true, result: { ok: true, output } };
  }
  if (ask.kind === "hello") {
    return { known: true, result: { ok: true, output: null } };
  }
  if (ask.kind === "t3-usage-history") {
    return {
      known: true,
      result: await attempt(
        () => readUsageHistory(ask.address, ask.days),
        logUnexpected,
      ),
    };
  }
  const connector = servedConnectors.find(
    ({ service }) => service === ask.service,
  );
  if (ask.kind === "sign-in") {
    const signIn = connector?.signIn;
    if (!signIn) return { known: false, result: UNKNOWN };
    return {
      known: true,
      result: await attempt(
        () => runStep(signIn, ask.client, ask.step),
        logUnexpected,
      ),
    };
  }
  if (ask.kind === "log-in") {
    const signIn = connector?.signIn;
    if (!signIn || !("logIn" in signIn)) {
      return { known: false, result: UNKNOWN };
    }
    const run = () => signIn.logIn(ask.settings, ask.entered);
    return { known: true, result: await attempt(run, logUnexpected) };
  }
  if (ask.kind === "find" || ask.kind === "look") {
    const find = connector?.find;
    if (!find) return { known: false, result: UNKNOWN };
    const run = () =>
      ask.kind === "find" ? search(find) : lookAt(ask.address, find);
    return { known: true, result: await attempt(run, logUnexpected) };
  }
  if (ask.kind === "api") {
    const api = connector?.homeApi;
    if (!api) return { known: false, result: UNKNOWN };
    const run = async () => {
      checkApiTarget(ask.path, ask.query);
      // Leave time to send the result before the hosted app stops waiting.
      const deadline = homeApiDeadline(ask);
      const isChange = ask.method !== "GET" || ask.effect === "write";
      if (isChange && (await api.own?.(ask, ask.saved, ownAddresses))) {
        throw new ToolError(
          "not_allowed",
          "This call would reach something Agent Tools itself uses.",
        );
      }
      const path = api.pathOf(ask.path);
      checkApiTarget(path, ask.query);
      const device = await api.device(ask.saved, ask, deadline);
      return sendApiAtHome(
        device,
        api.isAt,
        ask,
        path,
        () => api.headers?.(ask.saved, device, deadline) ?? {},
        deadline,
        api.filter,
      );
    };
    return {
      known: true,
      result: await attempt(run, () => "The machine at home failed."),
    };
  }
  if (ask.kind !== "call" && ask.kind !== "check") {
    return { known: false, result: UNKNOWN };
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
  const forTool = {
    ...context,
    ownAddresses,
    ...(ownHosts && { ownHosts: async () => ownHosts }),
  };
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
