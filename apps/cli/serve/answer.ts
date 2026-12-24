import { homeBoxConnectors } from "@agent-tools/catalog/home-box";
import {
  attempt,
  type HomeBoxAsk,
  type KeyStore,
  ToolError,
  type ToolResult,
} from "@agent-tools/internal";

/** The keys that came with a request, for its own user and service only. */
const keysIn = (ask: Exclude<HomeBoxAsk, { kind: "hello" }>): KeyStore => ({
  async read(userId, service) {
    if (userId !== ask.userId || service !== ask.service) {
      throw new ToolError("missing_key", `No ${service} keys were sent.`);
    }
    return ask.saved;
  },
});

const UNKNOWN: ToolResult = {
  ok: false,
  error: { code: "home_box_outdated", message: "This home box can't do that." },
};

/** Does what the hosted app asks, with the connectors marked for the home box and no others. */
export async function answer(
  ask: HomeBoxAsk,
): Promise<{ known: boolean; result: ToolResult }> {
  if (ask.kind === "hello") {
    return { known: true, result: { ok: true, output: null } };
  }
  const connector = homeBoxConnectors.find(
    ({ service }) => service === ask.service,
  );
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
  return {
    known: true,
    result: await attempt(() => tool.run(ask.input, context), logUnexpected),
  };
}

/** Only the kind of error. Its message could hold a key or what a device said. */
function logUnexpected(error: unknown): string {
  const kind = error instanceof Error ? error.name : "unknown";
  console.error(`Unexpected: ${kind}`);
  return `The home box failed (${kind}).`;
}
