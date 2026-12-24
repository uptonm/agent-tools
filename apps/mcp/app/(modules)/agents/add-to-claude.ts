import { mcpAddress } from "../../../auth/mcp-address";

/**
 * Claude's own dialog for this, with the name and the address filled in. It
 * shows both and asks before it adds anything. See "Custom connector install link" at
 * https://claude.com/docs/connectors/building/directory-vs-custom. ChatGPT and
 * Muse describe no such link, as of December 24, 2026.
 */
export const addToClaude = () =>
  `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${encodeURIComponent("Agent Tools")}&connectorUrl=${encodeURIComponent(mcpAddress())}`;
