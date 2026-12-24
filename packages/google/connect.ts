import { readFields, type ToolContext } from "@agent-tools/internal";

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
