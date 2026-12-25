import { columnOf, type PartId, partsOf } from "@agent-tools/internal";
import { type Permissions, settingOf } from "../access/permissions";
import type { KnownTask } from "../db/work";
import { toolboxes } from "../toolboxes";

// Whether an agent could take a task. It decides no call: `access/may-call.ts`
// does that for every tool, as always. This only says which tasks an agent is
// shown and may claim, so that it doesn't take one that it can't do.

/** Who asks. A machine has no limits, so it has no permissions here. */
export type Taker =
  | { readonly machineId: string }
  | { readonly agentId: string; readonly permissions: Permissions };

/** Where a tool has its setting. Undefined for a name that this version doesn't know. */
function placeOf(name: string) {
  for (const toolbox of toolboxes) {
    for (const { id, tools } of partsOf(toolbox)) {
      const tool = tools.find((each) => each.name === name);
      if (tool) return { part: id, column: columnOf(tool) };
    }
  }
}

/** A part that isn't in an agent's permissions is off for it, like anywhere else. */
const columnIsOn = (
  { columns }: Permissions,
  part: PartId,
  column: "reads" | "writes",
) => (columns.get(part)?.[column] ?? "off") !== "off";

function toolIsOn(permissions: Permissions, name: string): boolean {
  const place = placeOf(name);
  if (!place) return false;
  return settingOf(permissions, place.part, place.column, name) !== "off";
}

/** Whether an agent may claim anything at all: taking a task isn't Off for it. */
export const mayClaim = (taker: Taker) =>
  "machineId" in taker || toolIsOn(taker.permissions, "tasks_take_task");

/**
 * An agent could take a task if nothing that the task needs is Off for it. Ask
 * is enough: it can start, and its requests wait for the owner as always. A
 * task for one agent is only for that one.
 */
export function couldTake(taker: Taker, { needs, forAgentId }: KnownTask) {
  if ("machineId" in taker) return true;
  const { agentId, permissions } = taker;
  if (forAgentId !== null && forAgentId !== agentId) return false;
  return (
    needs.columns.every(({ part, column }) =>
      columnIsOn(permissions, part, column),
    ) && needs.tools.every((name) => toolIsOn(permissions, name))
  );
}
