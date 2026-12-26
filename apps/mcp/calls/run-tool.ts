import type { Tool, ToolContext } from "@agent-tools/internal";
import { apiNamed } from "../access/api-catalog";
import { callOnHomeBox } from "../home-box/call";
import { type AnyToolbox, isOwn, ownToolboxes } from "../toolboxes";
import { offeredConnectors } from "./offered";
import { markOutside } from "./outside-text";
import { type CalledBy, ownContext, toolContext } from "./tool-context";

export interface FoundTool {
  readonly toolbox: AnyToolbox & { readonly apiTools?: readonly Tool[] };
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
export async function findTool(
  userId: string,
  name: string,
): Promise<FoundTool | undefined> {
  const boxes = await offeredToolboxes(userId);
  const api = await apiNamed(boxes, name);
  if (!api) return findToolIn(boxes, name);
  const tool = api.byName.get(name);
  return tool && { tool, toolbox: api.toolbox };
}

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
  const output =
    toolbox.runsOn === "home-box" && !tool.fromApi
      ? await callOnHomeBox(userId, toolbox, tool, input)
      : await tool.run(input, {
          ...toolContext(userId, toolbox),
          ...(answer && { answer }),
        });
  return markOutside(output);
}
