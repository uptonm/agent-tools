import { cloudflare } from "@agent-tools/cloudflare";
import { discord } from "@agent-tools/discord";
import { github } from "@agent-tools/github";
import { google } from "@agent-tools/google";
import type { Connector, Tool } from "@agent-tools/internal";
import { linear } from "@agent-tools/linear";
import { spotify } from "@agent-tools/spotify";
import { t3Code } from "@agent-tools/t3-code";
import { vercel } from "@agent-tools/vercel";
import { homeBoxConnectors } from "./home-box";

/** Every connector, listed once, in the order in which people see them. */
export const connectors: readonly Connector[] = [
  github,
  linear,
  google,
  cloudflare,
  discord,
  spotify,
  vercel,
  t3Code,
  ...homeBoxConnectors,
];

/** Every tool. The CLI and the MCP server both read this. */
export const catalog: readonly Tool[] = connectors.flatMap(
  ({ tools }) => tools,
);
