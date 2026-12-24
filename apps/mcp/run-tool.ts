import type { Connector, Tool } from "@agent-tools/internal";
import { callOnHomeBox } from "./home-box/call";
import { offeredConnectors } from "./offered";
import { toolContext } from "./tool-context";

export interface FoundTool {
  readonly connector: Connector;
  readonly tool: Tool;
}

/** Finds a tool of the connectors that this user can have. */
export async function findTool(
  userId: string,
  name: string,
): Promise<FoundTool | undefined> {
  for (const connector of await offeredConnectors(userId)) {
    const tool = connector.tools.find((each) => each.name === name);
    if (tool) return { connector, tool };
  }
}

/** Runs a tool, whoever asks. Only for callTool, and for what the owner approved. */
export async function runTool(
  userId: string,
  { connector, tool }: FoundTool,
  input: unknown,
): Promise<unknown> {
  return connector.runsOn === "home-box"
    ? callOnHomeBox(userId, connector, tool, input)
    : tool.run(input, toolContext(userId, connector));
}
