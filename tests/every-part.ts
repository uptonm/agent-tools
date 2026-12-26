import { partsOf } from "@agent-tools/internal";
import { ownToolboxes, toolboxes } from "../apps/mcp/toolboxes";

/** Everything that has two columns for an agent: each connector's parts, and then the parts of Agent Tools itself. */
export const EVERY_PART = toolboxes.flatMap(partsOf).map(({ id }) => id);

/** Those of Agent Tools itself. Each came after the presets that an owner had by then. */
export const OWN_PARTS = ownToolboxes.map(({ service }) => service);

/** Every tool offered to a machine whose sign-in counts as the owner. */
export const EVERY_TOOL = toolboxes
  .flatMap(({ tools }) => tools)
  .filter(({ effect, startsOff }) => effect === "read" || !startsOff);
