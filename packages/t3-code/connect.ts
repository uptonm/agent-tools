import { createHash } from "node:crypto";
import { readFields, type ToolContext, ToolError } from "@agent-tools/internal";
import { createT3CodeClient, type T3CodeClient } from "./client";

export const fields = {
  address: {
    label: "address",
    kind: "setting",
    required: true,
    isAddress: true,
    help: "In T3 Code, turn on T3 Connect. Then copy it from Settings, Sharing & access, MCP URL. It starts with https:// and ends in /mcp.",
  },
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

const idOf = (accessToken: string) =>
  createHash("sha256").update(accessToken).digest("hex").slice(0, 16);

export const connect = async (context: ToolContext): Promise<T3CodeClient> =>
  createT3CodeClient(await readSignIn(context));

/** Names the sign-in that's there now, without giving it away. Connecting again makes another one. */
export const readSignInId = async (context: ToolContext): Promise<string> =>
  idOf((await readSignIn(context)).accessToken);

/**
 * Connects only with the sign-in that something was prepared for. T3 Code
 * knows a request again by its ID and its sign-in together, so with another
 * sign-in the same request would be done a second time.
 */
export async function connectAs(
  signInId: string,
  context: ToolContext,
): Promise<T3CodeClient> {
  const signIn = await readSignIn(context);
  if (idOf(signIn.accessToken) === signInId) return createT3CodeClient(signIn);
  throw new ToolError(
    "unauthorized",
    "T3 Code was connected again since this was prepared, so nothing was sent.",
  );
}
