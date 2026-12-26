import type { ServedConnector } from "@agent-tools/internal";
import { servedConnectors as registered } from "./served.generated";

/**
 * What `agent-tools serve` runs, and nothing else can run there. Only this list
 * is built into the CLI: the site's own, with what its pages show, is in
 * home-box.ts.
 */
export const servedConnectors: readonly ServedConnector[] = registered;
