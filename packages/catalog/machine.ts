import { graphiteTools } from "@agent-tools/graphite";
import type { Tool } from "@agent-tools/internal";
import { ttsTools } from "@agent-tools/tts";

/**
 * Tools that run inside the CLI, on the machine that calls them. They need no
 * account and no key. The hosted app and MCP don't have them.
 */
export const machineTools: readonly Tool[] = [...graphiteTools, ...ttsTools];
