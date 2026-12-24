import { assistant } from "@agent-tools/assistant";
import type { HomeBoxConnector } from "@agent-tools/internal";

/**
 * Every connector that runs on the home box. `agent-tools serve` is built from
 * this list alone, so nothing else can run there.
 */
export const homeBoxConnectors: readonly HomeBoxConnector[] = [assistant];
