import type { Tool, ToolContext } from "@agent-tools/internal";
import { callOnHomeBox } from "../home-box/call";
import { type AnyToolbox, isOwn, ownToolboxes } from "../toolboxes";
import { watched } from "../work/watch";
import { offeredConnectors } from "./offered";
import { markOutside } from "./outside-text";
import { type CalledBy, ownContext, toolContext } from "./tool-context";

export interface FoundTool {
  readonly toolbox: AnyToolbox;
  readonly tool: Tool;
}

export function findToolIn(
  toolboxes: readonly AnyToolbox[],
  name: string,
): FoundTool | undefined {
  for (const toolbox of toolboxes) {
    const tool = toolbox.tools.find((each) => each.name === name);
    if (tool) return { toolbox, tool };
  }
}

/** What this user can have tools of: the connectors that this server offers them, and every part of Agent Tools itself. */
export const offeredToolboxes = async (
  userId: string,
): Promise<readonly AnyToolbox[]> => [
  ...(await offeredConnectors(userId)),
  ...ownToolboxes,
];

/** Finds a tool of what this user can have. */
export const findTool = async (userId: string, name: string) =>
  findToolIn(await offeredToolboxes(userId), name);

/**
 * Runs a tool and marks its answer. Only for callTool, and for what the owner
 * approved. `answer` is their yes to the service's own question about this
 * exact call.
 */
export async function runTool(
  caller: CalledBy,
  { toolbox, tool }: FoundTool,
  input: unknown,
  answer?: ToolContext["answer"],
): Promise<unknown> {
  const { userId } = caller;
  if (isOwn(toolbox)) {
    return markOutside(await tool.run(input, ownContext(caller)));
  }
  // Tasks hears of what an agent writes into an issue with Linear's own tools.
  const output = await watched(caller, tool.name, input, (made) =>
    toolbox.runsOn === "home-box"
      ? callOnHomeBox(userId, toolbox, tool, input)
      : tool.run(input, {
          ...toolContext(userId, toolbox),
          ...(answer && { answer }),
          // A new issue's ID, which Tasks wrote down before Linear hears of it.
          ...(made && { newId: made.id }),
        }),
  );
  return markOutside(output);
}
