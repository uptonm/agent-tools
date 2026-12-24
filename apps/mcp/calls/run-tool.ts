import type { Connector, Tool, ToolContext } from "@agent-tools/internal";
import { callOnHomeBox } from "../home-box/call";
import { offeredConnectors } from "./offered";
import { markOutside } from "./outside-text";
import { toolContext } from "./tool-context";

export interface FoundTool {
  readonly connector: Connector;
  readonly tool: Tool;
}

export function findToolIn(
  connectors: readonly Connector[],
  name: string,
): FoundTool | undefined {
  for (const connector of connectors) {
    const tool = connector.tools.find((each) => each.name === name);
    if (tool) return { connector, tool };
  }
}

/** Finds a tool of the connectors that this user can have. */
export const findTool = async (userId: string, name: string) =>
  findToolIn(await offeredConnectors(userId), name);

interface HowToRun {
  /** Whether the owner makes this call, or approved it. */
  readonly isApproved: boolean;
  /** Their yes to the service's own question about this exact call. */
  readonly answer?: ToolContext["answer"];
}

/** Runs a tool and marks its answer. Only for callTool, and for what the owner approved. */
export async function runTool(
  userId: string,
  { connector, tool }: FoundTool,
  input: unknown,
  { isApproved, answer }: HowToRun,
): Promise<unknown> {
  const output =
    connector.runsOn === "home-box"
      ? await callOnHomeBox(userId, connector, tool, input)
      : await tool.run(input, {
          ...toolContext(userId, connector),
          isApproved,
          ...(answer && { answer }),
        });
  return markOutside(output);
}
