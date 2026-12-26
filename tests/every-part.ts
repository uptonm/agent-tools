import { partsOf } from "@agent-tools/internal";
import { mayMachineCall } from "../apps/mcp/access/machine-tools";
import { ownToolboxes, toolboxes } from "../apps/mcp/toolboxes";

/** Everything that has two columns for an agent: each connector's parts, and then the parts of Agent Tools itself. */
export const EVERY_PART = toolboxes.flatMap(partsOf).map(({ id }) => id);

/** Those of Agent Tools itself. Each came after the presets that an owner had by then. */
export const OWN_PARTS = ownToolboxes.map(({ service }) => service);

/** Every tool in the hosted catalog. */
export const EVERY_TOOL = toolboxes.flatMap(({ tools }) => tools);

/** A machine's own sign-in cannot use tools reserved for agents. */
export const EVERY_MACHINE_TOOL = EVERY_TOOL.filter(mayMachineCall);
export const MACHINE_OWN_PARTS = ownToolboxes
  .filter(({ tools }) => tools.some(mayMachineCall))
  .map(({ service }) => service);
