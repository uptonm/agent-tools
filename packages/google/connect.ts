import { readFields, type ToolContext } from "@agent-tools/internal";
import type { GoogleCredentials } from "./client";

export const clientFields = {
  clientId: {
    label: "OAuth client ID",
    kind: "setting",
    required: true,
    help: "In Google Cloud: Google Auth Platform, Clients. It must be a Web application client. docs/setup.md has every step.",
  },
  clientSecret: {
    label: "OAuth client secret",
    kind: "secret",
    required: true,
    help: "Google shows it once, when you create the client.",
  },
} as const;

/** Has no input on the Connectors page. Its Connect button fills it in. */
export const signInField = {
  refreshToken: {
    label: "sign-in",
    kind: "secret",
    required: true,
    help: "Press Connect.",
  },
} as const;

export const fields = { ...clientFields, ...signInField };

export function readCredentials(
  context: ToolContext,
): Promise<GoogleCredentials> {
  return readFields("google", fields, context);
}
