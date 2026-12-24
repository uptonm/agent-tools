import { type Connector, partsOf } from "@agent-tools/internal";
import { listLastCalls } from "../../../db/activity";
import { listAgents } from "../../../db/agents";

export interface Usage {
  /** How many agents may use it. Machines may use everything, so they aren't counted. */
  agents: number;
  /** When a call last worked, of those that are still kept. */
  lastUsedAt: Date | undefined;
}

export async function readUsage(
  userId: string,
): Promise<(connector: Connector) => Usage> {
  const [agents, lastCalls] = await Promise.all([
    listAgents(userId),
    listLastCalls(userId),
  ]);
  const connected = agents.filter(({ disconnectedAt }) => !disconnectedAt);
  return (connector) => ({
    agents: connected.filter(({ levels }) =>
      partsOf(connector).some(({ id }) => (levels.get(id) ?? "off") !== "off"),
    ).length,
    // The newest call comes first.
    lastUsedAt: lastCalls.find(({ tool }) =>
      connector.tools.some(({ name }) => name === tool),
    )?.lastAt,
  });
}
