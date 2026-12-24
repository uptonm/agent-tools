import {
  readFields,
  selfSignedField,
  type ToolContext,
  ToolError,
} from "@agent-tools/internal";
import { createProtectClient, type ProtectClient } from "./client";

export const fields = {
  address: {
    label: "console address",
    kind: "setting",
    required: true,
    isAddress: true,
    help: "On your home network, such as https://192.168.1.1: the console that runs Protect.",
  },
  // Not required, because a connection from before there was one has a user.
  apiKey: {
    label: "API key",
    kind: "secret",
    required: false,
    help: "On the console: Settings, Control Plane, Integrations, Create API key. It's enough for cameras, lights, sensors, chimes and the alarm.",
  },
  username: {
    label: "local username",
    kind: "setting",
    required: false,
    help: "For events, smart locks and turning a camera, which an API key can't do. A local user on the console, not your Ubiquiti account.",
  },
  password: {
    label: "password",
    kind: "secret",
    required: false,
    help: "That local user's password.",
  },
  acceptSelfSigned: selfSignedField,
} as const;

const missing = (what: string) =>
  new ToolError(
    "missing_key",
    `No protect ${what} yet. Add it on the Connectors page.`,
  );

export async function connect(context: ToolContext): Promise<ProtectClient> {
  const { username, password, ...rest } = await readFields(
    "protect",
    fields,
    context,
  );
  if (username && !password) throw missing(fields.password.label);
  if (password && !username) throw missing(fields.username.label);
  const user = username && password ? { username, password } : undefined;
  if (!user && !rest.apiKey) throw missing(fields.apiKey.label);
  return createProtectClient({ ...rest, user });
}
