import { readFields, type ToolContext, ToolError } from "@agent-tools/internal";
import { developmentClient } from "./client";

export const fields = {
  developmentKey: {
    label: "Development secret key",
    kind: "secret",
    required: true,
    help: "Use a separate key named Agent Tools. It has full access to Development.",
  },
} as const;
export async function connect(context: ToolContext) {
  const { developmentKey } = await readFields("clerk", fields, context);
  if (!context.isSeparateClerkKey?.(developmentKey))
    throw new ToolError(
      "not_allowed",
      "Use a separate Clerk key for Agent Tools.",
    );
  return {
    client: await developmentClient(developmentKey),
    owner: context.clerkOwner,
  };
}
export type Clerk = Awaited<ReturnType<typeof connect>>;
