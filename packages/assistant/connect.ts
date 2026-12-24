import {
  readFields,
  selfSignedField,
  type ToolContext,
  ToolError,
  type Values,
} from "@agent-tools/internal";
import { type AssistantClient, createAssistantClient } from "./client";

export const fields = {
  address: {
    label: "address",
    kind: "setting",
    required: true,
    isAddress: true,
    help: "On your home network, such as http://homeassistant.local:8123. It has to open in your browser, too, because you sign in there.",
  },
  acceptSelfSigned: selfSignedField,
} as const;

/** One of these comes with the settings. */
const tokenFields = {
  /** From the sign-in. */
  accessToken: {
    label: "sign-in",
    kind: "secret",
    required: false,
    help: "Press Connect.",
  },
  /** A long-lived token, from before there was a Connect button. */
  token: {
    label: "access token",
    kind: "secret",
    required: false,
    help: "Press Connect.",
  },
} as const;

/** What a sign-in needs of the settings. */
export const signInFields = ({ address = "", acceptSelfSigned }: Values) => ({
  address,
  acceptSelfSigned,
});

export async function connect(context: ToolContext): Promise<AssistantClient> {
  const { accessToken, token, ...device } = await readFields(
    "assistant",
    { ...fields, ...tokenFields },
    context,
  );
  const usable = accessToken ?? token;
  if (usable) return createAssistantClient({ ...device, token: usable });
  throw new ToolError(
    "missing_key",
    "Home Assistant isn't connected. Connect it on the Connectors page.",
  );
}
