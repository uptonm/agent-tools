import { readFields, type ToolContext, ToolError } from "@agent-tools/internal";
import { createT3CodeClient, type Relay, type T3CodeClient } from "./client";
import { usageAddress } from "./usage-address";

export const fields = {
  address: {
    label: "address",
    kind: "setting",
    required: true,
    isAddress: true,
    help: "In T3 Code, turn on T3 Connect. Then copy it from Settings, Sharing & access, MCP URL. It starts with https:// and ends in /mcp.",
  },
  usageAddress,
} as const;

/** Tools get it once the user has signed in. Nobody is asked for it. */
const tokenField = {
  accessToken: {
    label: "sign-in",
    kind: "secret",
    required: false,
    help: "Press Connect.",
  },
} as const;

async function readSignIn(context: ToolContext) {
  const { address, accessToken } = await readFields(
    "t3-code",
    { ...fields, ...tokenField },
    context,
  );
  if (accessToken) return { address, accessToken };
  throw new ToolError(
    "missing_key",
    "T3 Code isn't connected. Connect it on the Connectors page.",
  );
}

export const connect = async (
  context: ToolContext,
  relay?: Relay,
): Promise<T3CodeClient> =>
  createT3CodeClient(await readSignIn(context), relay);

export async function connectForApi(context: ToolContext) {
  const signIn = await readSignIn(context);
  return { client: createT3CodeClient(signIn), secrets: [signIn.accessToken] };
}
