import type { HomeBoxConnector } from "@agent-tools/internal";
import { homeBoxConnectors as registered } from "./home-box.generated";

/** Every connector that runs on the home box, as the site knows it. What runs there is in serve.ts. */
export const homeBoxConnectors: readonly HomeBoxConnector[] = registered;
