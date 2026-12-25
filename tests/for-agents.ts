import { connectors } from "@agent-tools/catalog";

/** Every connector that an agent can be allowed to use. One without tools is only for the site itself. */
export const forAgents = connectors.filter(({ tools }) => tools.length > 0);
