import { assistant } from "@agent-tools/assistant";
import { beszel } from "@agent-tools/beszel";
import type { HomeBoxConnector } from "@agent-tools/internal";
import { protect } from "@agent-tools/protect";
import { sonos } from "@agent-tools/sonos";
import { unifi } from "@agent-tools/unifi";
import { uptimeKuma } from "@agent-tools/uptime-kuma";

/**
 * Every connector that runs on the home box. `agent-tools serve` is built from
 * this list alone, so nothing else can run there.
 */
export const homeBoxConnectors: readonly HomeBoxConnector[] = [
  assistant,
  unifi,
  protect,
  sonos,
  beszel,
  uptimeKuma,
];
