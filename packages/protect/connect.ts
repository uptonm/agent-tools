import {
  readFields,
  selfSignedField,
  type ToolContext,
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
  username: {
    label: "local username",
    kind: "setting",
    required: true,
    help: "A local user on the console, not your Ubiquiti account.",
  },
  password: {
    label: "password",
    kind: "secret",
    required: true,
    help: "That local user's password.",
  },
  acceptSelfSigned: selfSignedField,
} as const;

export async function connect(context: ToolContext): Promise<ProtectClient> {
  return createProtectClient(await readFields("protect", fields, context));
}
