import {
  readFields,
  selfSignedField,
  type ToolContext,
} from "@agent-tools/internal";
import { type AssistantClient, createAssistantClient } from "./client";

export const fields = {
  address: {
    label: "address",
    kind: "setting",
    required: true,
    help: "On your home network, such as http://homeassistant.local:8123.",
  },
  token: {
    label: "access token",
    kind: "secret",
    required: true,
    help: "In Home Assistant: your profile, Security, Long-lived access tokens.",
  },
  acceptSelfSigned: selfSignedField,
} as const;

export async function connect(context: ToolContext): Promise<AssistantClient> {
  return createAssistantClient(await readFields("assistant", fields, context));
}
