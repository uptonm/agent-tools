import type { Connector } from "@agent-tools/internal";
import { mayCall } from "../../../access/may-call";
import { listLastCalls } from "../../../db/activity";
import { listAgents } from "../../../db/agents";
import { isIn } from "../agents/permissions";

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
  const callers = agents.filter(isIn).map(({ permissions }) => ({
    kind: "agent" as const,
    isWaiting: false,
    permissions,
  }));
  return (connector) => ({
    agents: callers.filter((caller) =>
      connector.tools.some(
        (tool) => mayCall(caller, connector, tool) !== "refuse",
      ),
    ).length,
    // The newest call comes first.
    lastUsedAt: lastCalls.find(({ tool }) =>
      connector.tools.some(({ name }) => name === tool),
    )?.lastAt,
  });
}
