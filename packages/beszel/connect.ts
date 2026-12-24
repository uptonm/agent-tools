import {
  readFields,
  selfSignedField,
  type ToolContext,
} from "@agent-tools/internal";
import { type BeszelClient, createBeszelClient } from "./client";

export const fields = {
  address: {
    label: "address",
    kind: "setting",
    required: true,
    isAddress: true,
    help: "Of the Beszel hub on your home network, such as http://192.168.1.5:8090.",
  },
  email: {
    label: "email",
    kind: "setting",
    required: true,
    help: "Of the Beszel user you see your systems and alerts with.",
  },
  password: {
    label: "password",
    kind: "secret",
    required: true,
    help: "That user's password.",
  },
  acceptSelfSigned: selfSignedField,
} as const;

export async function connect(context: ToolContext): Promise<BeszelClient> {
  return createBeszelClient(await readFields("beszel", fields, context));
}
