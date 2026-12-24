import type { Connector } from "@agent-tools/internal";

/** What the site calls the places that a connector can run in. */
export const PLACES = {
  hosted: "Cloud",
  "home-box": "Local",
} as const satisfies Record<Connector["runsOn"], string>;
