import { type ToolContext, ToolError } from "@agent-tools/internal";
import type { UnifiClient } from "./client";
import { connect } from "./connect";

/** What a tool needs that could take something offline. */
export interface UnifiContext {
  readonly client: UnifiClient;
  /** The MAC and IP addresses of the machine at home. */
  readonly ownAddresses: readonly string[];
  /** The host names that Agent Tools itself needs. Throws when they aren't known. */
  ownHosts(): Promise<readonly string[]>;
}

export const connectToChange = async (
  context: ToolContext,
): Promise<UnifiContext> => ({
  client: await connect(context),
  ownAddresses: context.ownAddresses ?? [],
  async ownHosts() {
    if (context.ownHosts) return context.ownHosts();
    throw new ToolError(
      "internal",
      "Agent Tools couldn't work out which names it needs itself, so no name was changed.",
    );
  },
});
