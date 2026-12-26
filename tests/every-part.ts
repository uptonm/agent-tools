import { partsOf } from "@agent-tools/internal";
import {
  machineToolboxes,
  ownToolboxes,
  toolboxes,
} from "../apps/mcp/toolboxes";

/** Everything that has two columns for an agent: each connector's parts, and then the parts of Agent Tools itself. */
export const EVERY_PART = toolboxes.flatMap(partsOf).map(({ id }) => id);

/** Those of Agent Tools itself. Each came after the presets that an owner had by then. */
export const OWN_PARTS = [...ownToolboxes, ...machineToolboxes].map(
  ({ service }) => service,
);

/** Every tool that a machine gets from the site. */
export const EVERY_TOOL = toolboxes.flatMap(({ tools }) =>
  tools.filter((tool) => !tool.onCallingMachine),
);
