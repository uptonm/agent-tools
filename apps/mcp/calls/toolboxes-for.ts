import type { Tool } from "@agent-tools/internal";
import { mayCall } from "../access/may-call";
import type { Caller } from "../auth/caller";
import { type AnyToolbox, ownToolboxes } from "../toolboxes";
import { connectedConnectors } from "./connected";
import { offeredToolboxes } from "./run-tool";

const ASKS_FIRST = "The owner has to approve each call before it runs.";

/** The tool as this caller sees it, or nothing when it may not call it. */
function show(caller: Caller, toolbox: AnyToolbox, tool: Tool): Tool[] {
  const verdict = mayCall(caller, toolbox, tool);
  if (verdict === "refuse") return [];
  if (verdict === "run") return [tool];
  return [{ ...tool, description: `${tool.description} ${ASKS_FIRST}` }];
}

/** The parts of Agent Tools itself are always there. Nothing has to be connected for them. */
const connectedToolboxes = async (
  userId: string,
): Promise<readonly AnyToolbox[]> => [
  ...(await connectedConnectors(userId)),
  ...ownToolboxes,
];

/**
 * The tools that a caller's list has, for MCP and the CLI alike. A machine
 * gets every tool. An agent only gets what it may call, of services that are
 * connected. Services without any are left out.
 */
export async function toolboxesFor(caller: Caller): Promise<AnyToolbox[]> {
  const isMachine = caller.kind === "machine";
  const list = isMachine ? offeredToolboxes : connectedToolboxes;
  return (await list(caller.userId))
    .map((toolbox) => ({
      ...toolbox,
      tools: toolbox.tools.flatMap((tool) => show(caller, toolbox, tool)),
    }))
    .filter(({ tools }) => tools.length > 0);
}
