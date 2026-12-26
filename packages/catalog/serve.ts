import { served as assistant } from "@agent-tools/assistant/serve";
import { served as beszel } from "@agent-tools/beszel/serve";
import type { ServedConnector } from "@agent-tools/internal";
import { served as protect } from "@agent-tools/protect/serve";
import { served as sonos } from "@agent-tools/sonos/serve";
import { served as t3Code } from "@agent-tools/t3-code/serve";
import { served as unifi } from "@agent-tools/unifi/serve";
import { served as uptimeKuma } from "@agent-tools/uptime-kuma/serve";

/**
 * What `agent-tools serve` runs, and nothing else can run there. Only this list
 * is built into the CLI: the site's own, with what its pages show, is in
 * home-box.ts.
 */
export const servedConnectors: readonly ServedConnector[] = [
  assistant,
  unifi,
  protect,
  sonos,
  beszel,
  uptimeKuma,
  t3Code,
];
