import { connectors } from "@agent-tools/catalog";
import type { Connector } from "@agent-tools/internal";
import { loadApi } from "../../../access/api-catalog";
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
  const loaded = new Map(
    (
      await Promise.all(
        connectors.flatMap((connector) => {
          const pending = loadApi(connector);
          return pending
            ? [
                pending.then(
                  (api) => [connector.service, api] as const,
                  () => [connector.service, undefined] as const,
                ),
              ]
            : [];
        }),
      )
    ).filter((entry) => entry[1]),
  );
  return (connector) => {
    const api = loaded.get(connector.service);
    const names = new Set([
      ...connector.tools.map(({ name }) => name),
      ...(api?.tools.map(({ name }) => name) ?? []),
    ]);
    return {
      agents: callers.filter(
        (caller) =>
          connector.tools.some(
            (tool) => mayCall(caller, connector, tool) !== "refuse",
          ) ||
          api?.tools.some(
            (tool) => mayCall(caller, api.toolbox, tool) !== "refuse",
          ),
      ).length,
      lastUsedAt: lastCalls.find(({ tool }) => names.has(tool))?.lastAt,
    };
  };
}
