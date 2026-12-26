import { graphiteExtraTools, graphiteTools } from "@agent-tools/graphite";
import type { Tool } from "@agent-tools/internal";
import { ttsExtraTools, ttsTools } from "@agent-tools/tts";

/**
 * Tools that run inside the CLI, on the machine that calls them. They need no
 * account and no key. The hosted app and MCP don't have them.
 */
export const standaloneTools: readonly Tool[] = [...graphiteTools, ...ttsTools];

export const agentMachineTools: readonly Tool[] = [
  ...graphiteExtraTools.map((tool) =>
    tool.effect === "read"
      ? { ...tool, approvesLocalOutput: true as const }
      : tool,
  ),
  ...ttsExtraTools,
].map((tool) => ({ ...tool, startsOff: true, onCallingMachine: true }));

export const machineTools: readonly Tool[] = [
  ...standaloneTools,
  ...agentMachineTools,
];
