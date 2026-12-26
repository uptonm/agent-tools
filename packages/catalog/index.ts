import type { Connector, Tool } from "@agent-tools/internal";
import { homeBoxConnectors } from "./home-box";
import { hostedConnectors } from "./hosted.generated";

/** Every connector, listed once, in the order in which people see them. */
export const connectors: readonly Connector[] = [
  ...hostedConnectors,
  ...homeBoxConnectors,
];

/** Every tool. The CLI and the MCP server both read this. */
export const catalog: readonly Tool[] = connectors.flatMap(
  ({ tools }) => tools,
);
