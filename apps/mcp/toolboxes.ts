import { connectors } from "@agent-tools/catalog";
import type { Connector } from "@agent-tools/internal";

/** Tools with one row on an agent's page, for its Reads and its Writes. Google has three. */
export type Toolbox = Pick<Connector, "service" | "label" | "access" | "tools">;

/** Everything that an agent can be allowed to use. Whatever isn't in this list, none can. */
export const toolboxes: readonly Toolbox[] = connectors;
