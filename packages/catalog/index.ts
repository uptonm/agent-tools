import { cloudflare } from "@agent-tools/cloudflare";
import { discord } from "@agent-tools/discord";
import { github } from "@agent-tools/github";
import { google } from "@agent-tools/google";
import type { Connector, Tool } from "@agent-tools/internal";
import { linear } from "@agent-tools/linear";
import { spotify } from "@agent-tools/spotify";
import { vercel } from "@agent-tools/vercel";
import { homeBoxConnectors } from "./home-box";

/** Every connector, listed once. The Connectors page and the status check read this. */
export const connectors: readonly Connector[] = [
  linear,
  vercel,
  discord,
  spotify,
  google,
  github,
  cloudflare,
  ...homeBoxConnectors,
];

/** Every tool. The CLI and the MCP server both read this. */
export const catalog: readonly Tool[] = connectors.flatMap(
  ({ tools }) => tools,
);
