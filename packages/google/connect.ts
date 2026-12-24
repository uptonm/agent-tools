import { readFields, type ToolContext } from "@agent-tools/internal";

/** The server's OAuth client. */
export const appFields = {
  clientId: {
    label: "client ID",
    kind: "setting",
    required: true,
    help: "Ends in .apps.googleusercontent.com.",
  },
  clientSecret: {
    label: "client secret",
    kind: "secret",
    required: true,
    help: "Google shows it once, when you create the client.",
  },
} as const;

const connectionFields = {
  accessToken: {
    label: "sign-in",
    kind: "secret",
    required: true,
    help: "Press Connect.",
  },
} as const;

/** What the tools call Google with. The hosted app keeps it fresh. */
export async function readAccessToken(context: ToolContext): Promise<string> {
  return (await readFields("google", connectionFields, context)).accessToken;
}
