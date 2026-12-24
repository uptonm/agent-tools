import {
  readFields,
  selfSignedField,
  type ToolContext,
} from "@agent-tools/internal";
import { createUnifiClient, type UnifiClient } from "./client";

export const fields = {
  address: {
    label: "controller address",
    kind: "setting",
    required: true,
    isAddress: true,
    help: "On your home network, such as https://192.168.1.1. For most consoles, your router's address.",
  },
  apiKey: {
    label: "API key",
    kind: "secret",
    required: true,
    help: "On the console: Settings, Control Plane, Integrations, Create API key.",
  },
  site: {
    label: "site",
    kind: "setting",
    required: false,
    help: "The site's internal name. Leave empty for default.",
  },
  acceptSelfSigned: selfSignedField,
} as const;

export async function connect(context: ToolContext): Promise<UnifiClient> {
  const values = await readFields("unifi", fields, context);
  return createUnifiClient({ ...values, site: values.site || "default" });
}
