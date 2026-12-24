import { connectors } from "@agent-tools/catalog";
import type { Connector } from "@agent-tools/internal";

/** Tools that an agent gets with one level, or with a few when its `access` says so. */
export type Toolbox = Pick<Connector, "service" | "label" | "access" | "tools">;

/** Everything that has a level. Whatever isn't in this list, no agent can use. */
export const toolboxes: readonly Toolbox[] = connectors;
