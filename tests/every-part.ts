import { partsOf } from "@agent-tools/internal";
import { ownToolboxes, toolboxes } from "../apps/mcp/toolboxes";

/** Everything that has two columns for an agent: each connector's parts, and then the parts of Agent Tools itself. */
export const EVERY_PART = toolboxes.flatMap(partsOf).map(({ id }) => id);

/** Those of Agent Tools itself. Each came after the presets that an owner had by then. */
export const OWN_PARTS = ownToolboxes.map(({ service }) => service);

/** Every tool from the site's boxes. */
export const EVERY_TOOL = toolboxes.flatMap(({ tools }) => tools);

/** Tools the owner's machine can call. */
export const EVERY_MACHINE_TOOL = EVERY_TOOL.filter(
  ({ name, onCallingMachine }) =>
    !onCallingMachine &&
    name !== "artifacts_provision_r2" &&
    name !== "tasks_raise_labels",
);
