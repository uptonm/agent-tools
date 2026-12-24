import { assistant } from "@agent-tools/assistant";
import { beszel } from "@agent-tools/beszel";
import type { HomeBoxConnector } from "@agent-tools/internal";
import { protect } from "@agent-tools/protect";
import { sonos } from "@agent-tools/sonos";
import { unifi } from "@agent-tools/unifi";
import { uptimeKuma } from "@agent-tools/uptime-kuma";

/** Every connector that runs on the home box, as the site knows it. What runs there is in serve.ts. */
export const homeBoxConnectors: readonly HomeBoxConnector[] = [
  assistant,
  unifi,
  protect,
  sonos,
  beszel,
  uptimeKuma,
];
