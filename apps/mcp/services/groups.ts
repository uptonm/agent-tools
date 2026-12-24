import type { Connector } from "@agent-tools/internal";

/** What the site calls the kinds of connectors, in its order. */
export const GROUPS: Record<Connector["group"], string> = {
  work: "Work",
  infrastructure: "Infrastructure",
  home: "Home and media",
};
